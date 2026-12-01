import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  RotateCcw,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
  ArrowRightLeft,
  Wifi,
  BookOpen,
  X,
  Check,
  Sparkles,
  Layers,
  Shield,
  FastForward,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc, OnlineSecretDoc } from '../services/roomService';
import {
  computeDeterministicRisicoReinforcement,
  computeDeterministicRisicoAttack,
  computeDeterministicRisicoManeuver,
} from '../utils/deterministicEngine';
import {
  CONTINENTS,
  CONTINENT_ORDER,
  TERRITORIES,
  TERRITORY_MAP,
  TERRITORY_CARDS,
  TERRITORY_CARD_MAP,
  OFFICIAL_OBJECTIVES,
  OBJECTIVE_MAP,
  TerritoryDef,
  TerritoryState,
  DiceCombatResult,
  getInitialArmiesForPlayerCount,
  getOwnedTerritories,
  getControlledContinents,
  calculateTurnReinforcements,
  evaluateTrisCombination,
  findBestTrisInHand,
  checkObjectiveStatus,
  resolveOfficialDiceCombat,
  shuffleArray,
} from '../data/risikoData';
import { RisikoMapBoard, ARMY_COLOR_TOKENS } from './RisikoMapBoard';
import { RisikoDiceTray } from './RisikoDiceTray';
import { RisikoPrivateDesk } from './RisikoPrivateDesk';

interface RisicoGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  mySecret?: OnlineSecretDoc | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
  onMutateGameState?: (
    mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
  ) => Promise<Record<string, unknown> | null>;
  onDealSecret?: (targetUid: string, payload: Record<string, unknown>) => Promise<void>;
}

type SetupStage = 'PIAZZAMENTO' | 'GIOCO';
type TurnPhase = 'RINFORZO' | 'ATTACCO' | 'MANOVRA';

interface PendingConquest {
  fromId: string;
  toId: string;
  minArmies: number;
  maxArmies: number;
}

interface RevealedObjective {
  id: string;
  title: string;
  description: string;
}

// Strictly <= 22 top-level keys (well below Firestore's 30-key limit)
interface RisikoState {
  kind: 'RISICO';
  setupStage: SetupStage;
  territories: Record<string, TerritoryState>;
  initialArmiesLeft: Record<string, number>;
  placementLeftThisTurn: number;
  currentTurnIdx: number;
  phase: TurnPhase;
  reinforcementsLeft: number;
  conqueredThisTurn: boolean;
  maneuverUsed: boolean;
  deck: string[];
  discardPile: string[];
  handsByPlayer: Record<string, string[]>;
  pendingConquest: PendingConquest | null;
  lastCombat: DiceCombatResult | null;
  combatSeq: number;
  battleLog: string[];
  roundNumber: number;
  eliminatedBy: Record<string, string>;
  winnerPlayerId: string | null;
  revealedWinningObjective: RevealedObjective | null;
  localObjectives: Record<string, string>;
}

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 3.6 + 2) % 96}%`,
  color: ['#fbbf24', '#ef4444', '#3b82f6', '#10b981', '#f97316', '#f4f1ea'][i % 6],
  dx: `${((i % 7) - 3) * 26}px`,
  rot: `${(i % 2 === 0 ? 1 : -1) * (360 + (i % 5) * 90)}deg`,
  dur: `${2.2 + (i % 4) * 0.35}s`,
  delay: `${(i % 6) * 0.14}s`,
}));

function buildInitialRisikoState(
  activePlayers: TablePlayer[],
  isOnline: boolean
): { state: RisikoState; dealtObjectives: Record<string, string> } {
  const playerCount = activePlayers.length;
  const startingPerPlayer = getInitialArmiesForPlayerCount(playerCount);

  const shuffledTerrs = shuffleArray(TERRITORIES);
  const territories: Record<string, TerritoryState> = {};
  const initialArmiesLeft: Record<string, number> = {};
  const handsByPlayer: Record<string, string[]> = {};

  activePlayers.forEach((p) => {
    initialArmiesLeft[p.id] = startingPerPlayer;
    handsByPlayer[p.id] = [];
  });

  // Distribuzione ufficiale delle 42 carte territorio: 1 armata iniziale su ogni territorio
  shuffledTerrs.forEach((t, idx) => {
    const owner = activePlayers[idx % playerCount];
    territories[t.id] = { ownerId: owner.id, armies: 1 };
    initialArmiesLeft[owner.id] = Math.max(0, (initialArmiesLeft[owner.id] ?? startingPerPlayer) - 1);
  });

  // Mazzo 44 carte territorio mescolato (42 territori + 2 Jolly)
  const deck = shuffleArray(TERRITORY_CARDS.map((c) => c.id));

  // Mazzo 14 Obiettivi Ufficiali mescolato: 1 segreto per giocatore
  // Preferisce obiettivi "Distruggi Colore" coerenti con i colori presenti al tavolo
  const activeColorSet = new Set(activePlayers.map((p) => p.color));
  const preferredPool = OFFICIAL_OBJECTIVES.filter(
    (obj) => obj.kind !== 'DESTROY_COLOR' || (obj.targetColor && activeColorSet.has(obj.targetColor))
  );
  const shuffledObjectives = shuffleArray(preferredPool);
  const dealtObjectives: Record<string, string> = {};
  const usedObjIds = new Set<string>();

  activePlayers.forEach((p) => {
    const pick =
      shuffledObjectives.find(
        (o) => !usedObjIds.has(o.id) && !(o.kind === 'DESTROY_COLOR' && o.targetColor === p.color)
      ) || shuffledObjectives.find((o) => !usedObjIds.has(o.id)) || OFFICIAL_OBJECTIVES[0];
    usedObjIds.add(pick.id);
    dealtObjectives[p.id] = pick.id;
  });

  const firstPlayer = activePlayers[0];
  const firstPool = initialArmiesLeft[firstPlayer.id] ?? 0;
  const firstBatch = Math.min(3, firstPool);
  const needsSetup = Object.values(initialArmiesLeft).some((v) => v > 0);
  const firstReinf = needsSetup
    ? 0
    : calculateTurnReinforcements(firstPlayer.id, territories).total;

  const state: RisikoState = {
    kind: 'RISICO',
    setupStage: needsSetup ? 'PIAZZAMENTO' : 'GIOCO',
    territories,
    initialArmiesLeft,
    placementLeftThisTurn: firstBatch,
    currentTurnIdx: 0,
    phase: 'RINFORZO',
    reinforcementsLeft: firstReinf,
    conqueredThisTurn: false,
    maneuverUsed: false,
    deck,
    discardPile: [],
    handsByPlayer,
    pendingConquest: null,
    lastCombat: null,
    combatSeq: 0,
    battleLog: [
      `Nuova partita WarWorld: 42 territori distribuiti (${startingPerPlayer} armate a testa).`,
      needsSetup
        ? `Fase Schieramento: ${firstPlayer.name} piazza ${firstBatch} armate (3 per turno).`
        : `Round 1 · ${firstPlayer.name} riceve +${firstReinf} armate di rinforzo.`,
    ],
    roundNumber: 1,
    eliminatedBy: {},
    winnerPlayerId: null,
    revealedWinningObjective: null,
    // In online mode, secret objectives live EXCLUSIVELY in /rooms/{roomId}/secrets/{uid}!
    localObjectives: isOnline ? {} : dealtObjectives,
  };

  return { state, dealtObjectives };
}

function drawTerritoryCard(
  deck: string[],
  discardPile: string[]
): { cardId: string | null; nextDeck: string[]; nextDiscard: string[] } {
  let workingDeck = [...deck];
  let workingDiscard = [...discardPile];

  if (workingDeck.length === 0 && workingDiscard.length > 0) {
    workingDeck = shuffleArray(workingDiscard);
    workingDiscard = [];
  }

  if (workingDeck.length === 0) {
    return { cardId: null, nextDeck: workingDeck, nextDiscard: workingDiscard };
  }

  const [cardId, ...rest] = workingDeck;
  return { cardId, nextDeck: rest, nextDiscard: workingDiscard };
}

export const RisicoGame: React.FC<RisicoGameProps> = ({
  players,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  mySecret,
  onPushGameState,
  onMutateGameState,
  onDealSecret,
}) => {
  const isOnline = Boolean(onlineRoom && onPushGameState);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;
  const activePlayers = useMemo(() => players.slice(0, 6), [players]);

  const [game, setGame] = useState<RisikoState | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [chosenAttackDice, setChosenAttackDice] = useState<number>(3);
  const [isRollingDice, setIsRollingDice] = useState<boolean>(false);
  const [deployStep, setDeployStep] = useState<number>(1);
  const [maneuverAmount, setManeuverAmount] = useState<number>(1);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [deskRevealed, setDeskRevealed] = useState<boolean>(false);
  const [localViewerId, setLocalViewerId] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const rollTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  useEffect(() => {
    return () => {
      if (rollTimeoutRef.current) window.clearTimeout(rollTimeoutRef.current);
    };
  }, []);

  // Commit helper (supports transactional Firestore updates online + instant local state)
  const commitGameState = useCallback(
    async (nextState: RisikoState) => {
      setGame(nextState);
      if (isOnline) {
        if (onMutateGameState) {
          await onMutateGameState(() => nextState as unknown as Record<string, unknown>);
        } else if (onPushGameState) {
          await onPushGameState(nextState as unknown as Record<string, unknown>);
        }
      }
    },
    [isOnline, onMutateGameState, onPushGameState]
  );

  // Sync from Firestore
  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const raw = onlineRoom.gameState as Partial<RisikoState>;
    if (raw.kind !== 'RISICO' || !raw.territories || !raw.setupStage) return;
    setGame(raw as RisikoState);
  }, [isOnline, onlineRoom?.gameState]);

  const initMatch = useCallback(async () => {
    if (activePlayers.length === 0) return;
    if (rollTimeoutRef.current) {
      window.clearTimeout(rollTimeoutRef.current);
      rollTimeoutRef.current = null;
    }
    setIsRollingDice(false);
    setSelectedSourceId(null);
    setSelectedTargetId(null);
    setSelectedCardIds([]);
    setDeskRevealed(false);

    const { state, dealtObjectives } = buildInitialRisikoState(activePlayers, isOnline);
    setGame(state);
    setLocalViewerId(activePlayers.find((p) => !p.isBot)?.id ?? activePlayers[0].id);

    if (isOnline && isHost) {
      if (onDealSecret) {
        await Promise.all(
          activePlayers.map((p) => {
            const obj = OBJECTIVE_MAP[dealtObjectives[p.id]] || OFFICIAL_OBJECTIVES[0];
            return onDealSecret(p.id, {
              objectiveId: obj.id,
              title: obj.title,
              description: obj.description,
              shortGoal: obj.shortGoal,
              targetColor: obj.targetColor ?? '',
            });
          })
        );
      }
      await commitGameState(state);
    }
  }, [activePlayers, isOnline, isHost, onDealSecret, commitGameState]);

  // Auto-init match when entering Risico
  useEffect(() => {
    if (activePlayers.length === 0) return;
    if (isOnline) {
      const gs = onlineRoom?.gameState as Partial<RisikoState> | undefined;
      if ((gs?.kind !== 'RISICO' || !gs.setupStage) && isHost) {
        void initMatch();
      }
    } else if (!game) {
      void initMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, isHost, activePlayers.length]);

  const currentPlayer = useMemo(() => {
    if (!game || activePlayers.length === 0) return activePlayers[0] || null;
    return activePlayers[game.currentTurnIdx % activePlayers.length] || activePlayers[0];
  }, [game, activePlayers]);

  // Privacy: Online -> strictly locked to currentUid; Local -> active human player (or chosen human seat, behind curtain)
  const viewerPlayer = useMemo(() => {
    if (isOnline) {
      return activePlayers.find((p) => p.id === currentUid) || null;
    }
    if (currentPlayer && !currentPlayer.isBot) {
      if (localViewerId && activePlayers.some((p) => p.id === localViewerId && !p.isBot)) {
        return activePlayers.find((p) => p.id === localViewerId) || currentPlayer;
      }
      return currentPlayer;
    }
    return (
      activePlayers.find((p) => p.id === localViewerId && !p.isBot) ||
      activePlayers.find((p) => !p.isBot) ||
      activePlayers[0] ||
      null
    );
  }, [isOnline, activePlayers, currentUid, currentPlayer, localViewerId]);

  // In local pass-and-play, hide the secret desk automatically when turn changes to another human
  const prevTurnIdxRef = useRef<number | null>(null);
  useEffect(() => {
    if (!game) return;
    if (prevTurnIdxRef.current !== null && prevTurnIdxRef.current !== game.currentTurnIdx) {
      setSelectedSourceId(null);
      setSelectedTargetId(null);
      setSelectedCardIds([]);
      if (!isOnline) {
        setDeskRevealed(false);
        const nextP = activePlayers[game.currentTurnIdx % activePlayers.length];
        if (nextP && !nextP.isBot) {
          setLocalViewerId(nextP.id);
        }
      }
    }
    prevTurnIdxRef.current = game.currentTurnIdx;
  }, [game?.currentTurnIdx, isOnline, activePlayers, game]);

  const isMyTurn = Boolean(
    game &&
      currentPlayer &&
      !game.winnerPlayerId &&
      (!isOnline ? !currentPlayer.isBot : currentPlayer.id === currentUid)
  );

  // Sync chosenAttackDice when source changes
  useEffect(() => {
    if (!game || !selectedSourceId) return;
    const srcArmies = game.territories[selectedSourceId]?.armies ?? 0;
    const maxDice = Math.max(1, Math.min(3, srcArmies - 1));
    setChosenAttackDice((prev) => Math.min(maxDice, Math.max(1, prev)));
  }, [game, selectedSourceId]);

  // Sync maneuverAmount when maneuver source changes
  useEffect(() => {
    if (!game || game.phase !== 'MANOVRA' || !selectedSourceId) return;
    const maxMove = Math.max(1, (game.territories[selectedSourceId]?.armies ?? 2) - 1);
    setManeuverAmount((prev) => Math.min(maxMove, Math.max(1, prev)));
  }, [game, selectedSourceId]);

  const viewerHand = useMemo(() => {
    if (!game || !viewerPlayer) return [];
    return game.handsByPlayer[viewerPlayer.id] || [];
  }, [game, viewerPlayer]);

  const viewerOwnedSet = useMemo(() => {
    if (!game || !viewerPlayer) return new Set<string>();
    return new Set(getOwnedTerritories(viewerPlayer.id, game.territories));
  }, [game, viewerPlayer]);

  const currentPlayerHand = useMemo(() => {
    if (!game || !currentPlayer) return [];
    return game.handsByPlayer[currentPlayer.id] || [];
  }, [game, currentPlayer]);

  const mustTradeTris = Boolean(
    game &&
      game.setupStage === 'GIOCO' &&
      game.phase === 'RINFORZO' &&
      currentPlayerHand.length >= 5
  );

  // Viewer's strictly private secret objective
  const viewerObjective = useMemo(() => {
    if (!viewerPlayer) {
      return {
        id: '',
        title: 'Obiettivo Segreto',
        description: 'In attesa distribuzione carte...',
        progressText: '',
        fulfilled: false,
        isFallback24: false,
      };
    }

    let objId = '';
    let fallbackTitle = 'Obiettivo Segreto';
    let fallbackDesc = 'In attesa della distribuzione dal mazzo ufficiale...';

    if (isOnline && mySecret?.gameType === 'RISICO') {
      const p = mySecret.payload as {
        objectiveId?: string;
        title?: string;
        description?: string;
      };
      objId = p.objectiveId || '';
      if (p.title) fallbackTitle = p.title;
      if (p.description) fallbackDesc = p.description;
    } else if (!isOnline && game) {
      objId = game.localObjectives[viewerPlayer.id] || '';
    }

    const def = OBJECTIVE_MAP[objId];
    const status = game
      ? checkObjectiveStatus(
          objId,
          viewerPlayer.id,
          activePlayers,
          game.territories,
          game.eliminatedBy
        )
      : { fulfilled: false, progressText: '', isFallback24: false };

    return {
      id: def?.id || objId,
      title: def?.title || fallbackTitle,
      description: def?.description || fallbackDesc,
      progressText: status.progressText,
      fulfilled: status.fulfilled,
      isFallback24: status.isFallback24,
    };
  }, [viewerPlayer, isOnline, mySecret, game, activePlayers]);

  // --- GAME ACTIONS ---

  const advancePlacementOrStartGame = useCallback(
    (base: RisikoState): RisikoState => {
      const everyoneDone = activePlayers.every(
        (p) => (base.initialArmiesLeft[p.id] ?? 0) <= 0
      );

      if (everyoneDone) {
        const firstPlayer = activePlayers[0];
        const breakdown = calculateTurnReinforcements(firstPlayer.id, base.territories);
        return {
          ...base,
          setupStage: 'GIOCO',
          currentTurnIdx: 0,
          phase: 'RINFORZO',
          reinforcementsLeft: breakdown.total,
          placementLeftThisTurn: 0,
          conqueredThisTurn: false,
          maneuverUsed: false,
          roundNumber: 1,
          battleLog: [
            `Schieramento completato! Inizia il Round 1: ${firstPlayer.name} riceve +${breakdown.total} armate di rinforzo.`,
            ...base.battleLog.slice(0, 16),
          ],
        };
      }

      for (let step = 1; step <= activePlayers.length; step++) {
        const nextIdx = (base.currentTurnIdx + step) % activePlayers.length;
        const candidate = activePlayers[nextIdx];
        const rem = base.initialArmiesLeft[candidate.id] ?? 0;
        if (rem > 0) {
          const batch = Math.min(3, rem);
          return {
            ...base,
            currentTurnIdx: nextIdx,
            placementLeftThisTurn: batch,
            battleLog: [
              `Schieramento · ${candidate.name} piazza ${batch} armate (rimaste ${rem}).`,
              ...base.battleLog.slice(0, 16),
            ],
          };
        }
      }
      return base;
    },
    [activePlayers]
  );

  // Fine Turno Ufficiale: pesca 1 carta territorio se conquistato almeno 1 territorio, poi passa al prossimo giocatore attivo
  const finishCurrentTurn = useCallback(
    async (baseGame?: RisikoState) => {
      const g = baseGame || game;
      if (!g || g.winnerPlayerId || g.pendingConquest) return;
      const actor = activePlayers[g.currentTurnIdx % activePlayers.length];
      if (!actor) return;

      let nextDeck = g.deck;
      let nextDiscard = g.discardPile;
      const nextHands = { ...g.handsByPlayer };
      const logEntries: string[] = [];

      if (g.conqueredThisTurn) {
        const drawn = drawTerritoryCard(nextDeck, nextDiscard);
        nextDeck = drawn.nextDeck;
        nextDiscard = drawn.nextDiscard;
        if (drawn.cardId) {
          nextHands[actor.id] = [...(nextHands[actor.id] || []), drawn.cardId];
          tabletopSound.playCardFlip();
          logEntries.push(`${actor.name} pesca 1 carta coperta dal mazzo per la conquista effettuata.`);
        }
      }

      for (let step = 1; step <= activePlayers.length; step++) {
        const nextIdx = (g.currentTurnIdx + step) % activePlayers.length;
        const candidate = activePlayers[nextIdx];
        const ownedCount = getOwnedTerritories(candidate.id, g.territories).length;
        if (ownedCount > 0) {
          const breakdown = calculateTurnReinforcements(candidate.id, g.territories);
          const nextRound = nextIdx <= g.currentTurnIdx ? g.roundNumber + 1 : g.roundNumber;
          const contNote =
            breakdown.continentBonuses.length > 0
              ? ` (${breakdown.continentBonuses.map((b) => `${b.continent.name} +${b.bonus}`).join(', ')})`
              : '';
          logEntries.unshift(
            `Turno di ${candidate.name}: +${breakdown.total} armate di rinforzo${contNote}.`
          );

          const nextState: RisikoState = {
            ...g,
            currentTurnIdx: nextIdx,
            phase: 'RINFORZO',
            reinforcementsLeft: breakdown.total,
            conqueredThisTurn: false,
            maneuverUsed: false,
            pendingConquest: null,
            deck: nextDeck,
            discardPile: nextDiscard,
            handsByPlayer: nextHands,
            roundNumber: nextRound,
            battleLog: [...logEntries, ...g.battleLog].slice(0, 18),
          };
          setSelectedSourceId(null);
          setSelectedTargetId(null);
          setSelectedCardIds([]);
          await commitGameState(nextState);
          return;
        }
      }
    },
    [game, activePlayers, commitGameState]
  );

  // Scambio Tris Ufficiale nella Fase Rinforzo
  const handlePlayTris = useCallback(
    async (cardIds: string[]) => {
      if (!game || !currentPlayer || !isMyTurn || game.setupStage !== 'GIOCO' || game.phase !== 'RINFORZO') {
        return;
      }
      const hand = game.handsByPlayer[currentPlayer.id] || [];
      if (!cardIds.every((id) => hand.includes(id))) return;

      const ownedSet = new Set(getOwnedTerritories(currentPlayer.id, game.territories));
      const evalRes = evaluateTrisCombination(cardIds, ownedSet);
      if (!evalRes.valid) return;

      tabletopSound.playCoinClink();
      const remainingHand = hand.filter((id) => !cardIds.includes(id));
      const bonusNote =
        evalRes.ownedBonus > 0
          ? ` (+${evalRes.ownedBonus} bonus territori posseduti: ${evalRes.ownedMatches.join(', ')})`
          : '';

      const nextState: RisikoState = {
        ...game,
        reinforcementsLeft: game.reinforcementsLeft + evalRes.totalBonus,
        handsByPlayer: {
          ...game.handsByPlayer,
          [currentPlayer.id]: remainingHand,
        },
        discardPile: [...game.discardPile, ...cardIds],
        battleLog: [
          `${currentPlayer.name} gioca ${evalRes.label}${bonusNote} → +${evalRes.totalBonus} armate!`,
          ...game.battleLog.slice(0, 17),
        ],
      };

      setSelectedCardIds([]);
      await commitGameState(nextState);
    },
    [game, currentPlayer, isMyTurn, commitGameState]
  );

  // Risoluzione immediata del lancio dadi (usato sia dal giocatore dopo l'animazione sia dal Bot)
  const applyDiceAttackResult = useCallback(
    async (
      currentState: RisikoState,
      sourceId: string,
      targetId: string,
      numAtkDice: number
    ): Promise<RisikoState> => {
      const src = currentState.territories[sourceId];
      const trg = currentState.territories[targetId];
      if (!src || !trg || src.armies < 2) return currentState;

      const srcDef = TERRITORY_MAP[sourceId];
      const trgDef = TERRITORY_MAP[targetId];
      const attacker = activePlayers.find((p) => p.id === src.ownerId)!;
      const defender = activePlayers.find((p) => p.id === trg.ownerId)!;

      const safeAtkDice = Math.max(1, Math.min(3, numAtkDice, src.armies - 1));
      const safeDefDice = Math.max(1, Math.min(3, trg.armies));

      const rawAtk = Array.from({ length: safeAtkDice }, () => Math.floor(Math.random() * 6) + 1);
      const rawDef = Array.from({ length: safeDefDice }, () => Math.floor(Math.random() * 6) + 1);
      const resolved = resolveOfficialDiceCombat(rawAtk, rawDef);

      const nextTerritories = { ...currentState.territories };
      const remAtk = src.armies - resolved.attackerLosses;
      const remDef = trg.armies - resolved.defenderLosses;

      let conquered = false;
      let eliminatedDefender = false;
      let pendingConquest: PendingConquest | null = null;
      const nextHands = { ...currentState.handsByPlayer };
      const nextEliminatedBy = { ...currentState.eliminatedBy };

      if (remDef <= 0) {
        conquered = true;
        tabletopSound.playBellChime();
        const minMove = Math.min(safeAtkDice, Math.max(1, remAtk - 1));
        const maxMove = Math.max(1, remAtk - 1);

        if (minMove === maxMove || attacker.isBot) {
          // Spostamento diretto (unico valore possibile oppure Automa CPU)
          const moveQty = attacker.isBot ? maxMove : minMove;
          nextTerritories[sourceId] = { ...src, armies: remAtk - moveQty };
          nextTerritories[targetId] = { ownerId: src.ownerId, armies: moveQty };
        } else {
          // Attesa scelta ufficiale dell'attaccante (minMove .. maxMove)
          nextTerritories[sourceId] = { ...src, armies: remAtk - minMove };
          nextTerritories[targetId] = { ownerId: src.ownerId, armies: minMove };
          pendingConquest = {
            fromId: sourceId,
            toId: targetId,
            minArmies: minMove,
            maxArmies: maxMove,
          };
        }

        // Verifica eliminazione completa del difensore (eredità carte territorio!)
        const defenderLeft = getOwnedTerritories(defender.id, nextTerritories).length;
        if (defenderLeft === 0) {
          eliminatedDefender = true;
          nextEliminatedBy[defender.id] = attacker.id;
          const lootCards = nextHands[defender.id] || [];
          if (lootCards.length > 0) {
            nextHands[attacker.id] = [...(nextHands[attacker.id] || []), ...lootCards];
            nextHands[defender.id] = [];
          }
        }
      } else {
        nextTerritories[sourceId] = { ...src, armies: remAtk };
        nextTerritories[targetId] = { ...trg, armies: remDef };
      }

      const combatResult: DiceCombatResult = {
        attackerId: attacker.id,
        defenderId: defender.id,
        attackerName: attacker.name,
        defenderName: defender.name,
        attackerColor: attacker.color,
        defenderColor: defender.color,
        fromTerritoryId: sourceId,
        toTerritoryId: targetId,
        fromTerritoryName: srcDef.name,
        toTerritoryName: trgDef.name,
        attackDice: resolved.attackDice,
        defenseDice: resolved.defenseDice,
        pairs: resolved.pairs,
        attackerLosses: resolved.attackerLosses,
        defenderLosses: resolved.defenderLosses,
        conquered,
        eliminatedDefender,
      };

      const logMsg = conquered
        ? `${attacker.name} CONQUISTA ${trgDef.name} da ${srcDef.name}! (${resolved.attackDice.join('-')} vs ${resolved.defenseDice.join('-')})${
            eliminatedDefender ? ` · ${defender.name} ELIMINATO!` : ''
          }`
        : `${srcDef.shortName} → ${trgDef.shortName}: [${resolved.attackDice.join(',')}] vs [${resolved.defenseDice.join(',')}] (-${resolved.attackerLosses} Att, -${resolved.defenderLosses} Dif)`;

      // Controllo conquista totale (42/42) o vittoria automatica del Bot in locale
      let winnerPlayerId = currentState.winnerPlayerId;
      let revealedWinningObjective = currentState.revealedWinningObjective;
      const totalOwned = getOwnedTerritories(attacker.id, nextTerritories).length;

      if (totalOwned === TERRITORIES.length) {
        winnerPlayerId = attacker.id;
        revealedWinningObjective = {
          id: 'total_world',
          title: 'Dominio Mondiale Totale',
          description: 'Conquista completa di tutti i 42 territori della mappa!',
        };
        tabletopSound.playPrizeFanfare();
        onRecordWin(attacker.id);
      } else if (!isOnline && attacker.isBot) {
        const botObjId = currentState.localObjectives[attacker.id];
        const status = checkObjectiveStatus(
          botObjId,
          attacker.id,
          activePlayers,
          nextTerritories,
          nextEliminatedBy
        );
        if (status.fulfilled) {
          const def = OBJECTIVE_MAP[botObjId];
          winnerPlayerId = attacker.id;
          revealedWinningObjective = def
            ? { id: def.id, title: def.title, description: def.description }
            : null;
          tabletopSound.playPrizeFanfare();
          onRecordWin(attacker.id);
        }
      }

      const nextState: RisikoState = {
        ...currentState,
        territories: nextTerritories,
        conqueredThisTurn: currentState.conqueredThisTurn || conquered,
        pendingConquest: winnerPlayerId ? null : pendingConquest,
        lastCombat: combatResult,
        combatSeq: currentState.combatSeq + 1,
        handsByPlayer: nextHands,
        eliminatedBy: nextEliminatedBy,
        winnerPlayerId,
        revealedWinningObjective,
        battleLog: [logMsg, ...currentState.battleLog.slice(0, 17)],
      };

      if (conquered) {
        setSelectedTargetId(null);
      }
      await commitGameState(nextState);
      return nextState;
    },
    [activePlayers, commitGameState, isOnline, onRecordWin]
  );

  // Lancio Dadi animato dal giocatore umano
  const handleRollAttack = useCallback(() => {
    if (
      !game ||
      !isMyTurn ||
      isRollingDice ||
      game.setupStage !== 'GIOCO' ||
      game.phase !== 'ATTACCO' ||
      game.pendingConquest ||
      !selectedSourceId ||
      !selectedTargetId
    ) {
      return;
    }
    const src = game.territories[selectedSourceId];
    const trg = game.territories[selectedTargetId];
    if (!src || !trg || src.armies < 2 || trg.ownerId === src.ownerId) return;

    tabletopSound.playDiceRoll();
    setIsRollingDice(true);
    const snapshot = game;
    const sId = selectedSourceId;
    const tId = selectedTargetId;
    const diceCount = chosenAttackDice;

    rollTimeoutRef.current = window.setTimeout(() => {
      setIsRollingDice(false);
      void applyDiceAttackResult(snapshot, sId, tId, diceCount);
    }, 620);
  }, [game, isMyTurn, isRollingDice, selectedSourceId, selectedTargetId, chosenAttackDice, applyDiceAttackResult]);

  // Conferma Avanzata Post-Conquista
  const handleConfirmConquestMove = useCallback(
    async (desiredTotalInTarget: number) => {
      if (!game || !game.pendingConquest || !isMyTurn) return;
      const { fromId, toId, minArmies, maxArmies } = game.pendingConquest;
      const clamped = Math.max(minArmies, Math.min(maxArmies, desiredTotalInTarget));
      const extraToShift = clamped - minArmies;

      const src = game.territories[fromId];
      const trg = game.territories[toId];
      if (!src || !trg) return;

      tabletopSound.playTokenPlace();
      const nextTerr = {
        ...game.territories,
        [fromId]: { ...src, armies: src.armies - extraToShift },
        [toId]: { ...trg, armies: trg.armies + extraToShift },
      };

      const nextState: RisikoState = {
        ...game,
        territories: nextTerr,
        pendingConquest: null,
        battleLog: [
          `Avanzata confermata: ${clamped} armate schierate in ${TERRITORY_MAP[toId]?.name}.`,
          ...game.battleLog.slice(0, 17),
        ],
      };
      setSelectedSourceId(toId);
      setSelectedTargetId(null);
      await commitGameState(nextState);
    },
    [game, isMyTurn, commitGameState]
  );

  // Conferma Spostamento Strategico Ufficiale (1 solo per turno -> chiude il turno!)
  const handleConfirmStrategicManeuver = useCallback(async () => {
    if (
      !game ||
      !currentPlayer ||
      !isMyTurn ||
      game.setupStage !== 'GIOCO' ||
      game.phase !== 'MANOVRA' ||
      game.maneuverUsed ||
      !selectedSourceId ||
      !selectedTargetId
    ) {
      return;
    }

    const src = game.territories[selectedSourceId];
    const trg = game.territories[selectedTargetId];
    if (!src || !trg || src.ownerId !== currentPlayer.id || trg.ownerId !== currentPlayer.id) return;

    const maxMove = src.armies - 1;
    if (maxMove < 1) return;
    const qty = Math.max(1, Math.min(maxMove, maneuverAmount));

    tabletopSound.playTokenPlace();
    const nextTerr = {
      ...game.territories,
      [selectedSourceId]: { ...src, armies: src.armies - qty },
      [selectedTargetId]: { ...trg, armies: trg.armies + qty },
    };

    const movedState: RisikoState = {
      ...game,
      territories: nextTerr,
      maneuverUsed: true,
      battleLog: [
        `${currentPlayer.name} sposta ${qty} ${qty === 1 ? 'armata' : 'armate'} da ${
          TERRITORY_MAP[selectedSourceId]?.shortName
        } a ${TERRITORY_MAP[selectedTargetId]?.shortName} (spostamento strategico).`,
        ...game.battleLog.slice(0, 17),
      ],
    };

    await finishCurrentTurn(movedState);
  }, [game, currentPlayer, isMyTurn, selectedSourceId, selectedTargetId, maneuverAmount, finishCurrentTurn]);

  // Dichiarazione Ufficiale Vittoria (Rivela Carta Obiettivo Segreto!)
  const handleClaimObjectiveVictory = useCallback(async () => {
    if (!game || !viewerPlayer || !viewerObjective.fulfilled || game.winnerPlayerId) return;
    tabletopSound.playPrizeFanfare();
    onRecordWin(viewerPlayer.id);
    const nextState: RisikoState = {
      ...game,
      winnerPlayerId: viewerPlayer.id,
      pendingConquest: null,
      revealedWinningObjective: {
        id: viewerObjective.id,
        title: viewerObjective.title,
        description: viewerObjective.description,
      },
      battleLog: [
        `VITTORIA! ${viewerPlayer.name} rivela l'obiettivo segreto "${viewerObjective.title}" e vince la partita!`,
        ...game.battleLog.slice(0, 17),
      ],
    };
    await commitGameState(nextState);
  }, [game, viewerPlayer, viewerObjective, onRecordWin, commitGameState]);

  // Auto-completa la fase di schieramento iniziale (opzionale per chi vuole entrare subito nel vivo)
  const handleAutoFinishSetup = useCallback(async () => {
    if (!game || game.setupStage !== 'PIAZZAMENTO' || !isHost) return;
    const nextTerr = { ...game.territories };
    const nextInitLeft: Record<string, number> = {};

    for (const p of activePlayers) {
      let rem = game.initialArmiesLeft[p.id] ?? 0;
      const owned = getOwnedTerritories(p.id, nextTerr);
      let cursor = 0;
      while (rem > 0 && owned.length > 0) {
        const tId = owned[cursor % owned.length];
        nextTerr[tId] = { ...nextTerr[tId], armies: nextTerr[tId].armies + 1 };
        rem -= 1;
        cursor += 1;
      }
      nextInitLeft[p.id] = 0;
    }

    tabletopSound.playUnlockChime();
    const finalized = advancePlacementOrStartGame({
      ...game,
      territories: nextTerr,
      initialArmiesLeft: nextInitLeft,
      placementLeftThisTurn: 0,
    });
    await commitGameState(finalized);
  }, [game, isHost, activePlayers, advancePlacementOrStartGame, commitGameState]);

  // Click su un territorio sulla plancia
  const handleTerritoryClick = useCallback(
    async (tDef: TerritoryDef) => {
      if (!game || !currentPlayer || !isMyTurn || isRollingDice || game.winnerPlayerId || game.pendingConquest) {
        return;
      }
      const tState = game.territories[tDef.id];
      if (!tState) return;

      // 1. FASE SCHIERAMENTO INIZIALE (3 armate per volta)
      if (game.setupStage === 'PIAZZAMENTO') {
        if (tState.ownerId !== currentPlayer.id || game.placementLeftThisTurn <= 0) return;
        const qty = Math.min(deployStep, game.placementLeftThisTurn);
        tabletopSound.playTokenPlace();

        const nextTerr = {
          ...game.territories,
          [tDef.id]: { ...tState, armies: tState.armies + qty },
        };
        const nextInitLeft = {
          ...game.initialArmiesLeft,
          [currentPlayer.id]: Math.max(0, (game.initialArmiesLeft[currentPlayer.id] ?? 0) - qty),
        };
        const nextBatchLeft = game.placementLeftThisTurn - qty;

        let nextState: RisikoState = {
          ...game,
          territories: nextTerr,
          initialArmiesLeft: nextInitLeft,
          placementLeftThisTurn: nextBatchLeft,
          battleLog: [
            `${currentPlayer.name} schiera +${qty} in ${tDef.shortName}.`,
            ...game.battleLog.slice(0, 17),
          ],
        };

        if (nextBatchLeft <= 0) {
          nextState = advancePlacementOrStartGame(nextState);
        }
        await commitGameState(nextState);
        return;
      }

      // 2. FASE 1: RINFORZO
      if (game.phase === 'RINFORZO') {
        if (tState.ownerId !== currentPlayer.id || game.reinforcementsLeft <= 0) return;
        const qty = Math.min(deployStep, game.reinforcementsLeft);
        tabletopSound.playTokenPlace();

        const nextTerr = {
          ...game.territories,
          [tDef.id]: { ...tState, armies: tState.armies + qty },
        };
        const nextLeft = game.reinforcementsLeft - qty;
        const canAutoAdvance = nextLeft === 0 && !mustTradeTris;

        const nextState: RisikoState = {
          ...game,
          territories: nextTerr,
          reinforcementsLeft: nextLeft,
          phase: canAutoAdvance ? 'ATTACCO' : 'RINFORZO',
          battleLog: [
            `${currentPlayer.name} rinforza ${tDef.shortName} (+${qty}).`,
            ...game.battleLog.slice(0, 17),
          ],
        };
        await commitGameState(nextState);
        return;
      }

      // 3. FASE 2: ATTACCO
      if (game.phase === 'ATTACCO') {
        if (tState.ownerId === currentPlayer.id) {
          if (tState.armies < 2) return;
          setSelectedSourceId(tDef.id);
          setSelectedTargetId(null);
          return;
        }
        if (selectedSourceId) {
          const srcDef = TERRITORY_MAP[selectedSourceId];
          if (srcDef?.neighbors.includes(tDef.id)) {
            setSelectedTargetId(tDef.id);
          }
        }
        return;
      }

      // 4. FASE 3: SPOSTAMENTO STRATEGICO (1 solo spostamento tra confinanti)
      if (game.phase === 'MANOVRA') {
        if (tState.ownerId !== currentPlayer.id || game.maneuverUsed) return;
        if (!selectedSourceId) {
          if (tState.armies >= 2) {
            setSelectedSourceId(tDef.id);
            setSelectedTargetId(null);
            setManeuverAmount(Math.max(1, tState.armies - 1));
          }
          return;
        }
        if (selectedSourceId === tDef.id) {
          setSelectedSourceId(null);
          setSelectedTargetId(null);
          return;
        }
        const srcDef = TERRITORY_MAP[selectedSourceId];
        if (srcDef?.neighbors.includes(tDef.id)) {
          setSelectedTargetId(tDef.id);
        } else if (tState.armies >= 2) {
          setSelectedSourceId(tDef.id);
          setSelectedTargetId(null);
          setManeuverAmount(Math.max(1, tState.armies - 1));
        }
      }
    },
    [
      game,
      currentPlayer,
      isMyTurn,
      isRollingDice,
      deployStep,
      mustTradeTris,
      selectedSourceId,
      advancePlacementOrStartGame,
      commitGameState,
    ]
  );

  // --- MOTORE DETERMINISTICO AUTOMA CPU (Solo Locale, Zero AI) ---
  useEffect(() => {
    if (isOnline || !game || !currentPlayer || !currentPlayer.isBot || game.winnerPlayerId) {
      return;
    }

    const timer = window.setTimeout(() => {
      // A. Schieramento Iniziale Bot
      if (game.setupStage === 'PIAZZAMENTO') {
        const decision = computeDeterministicRisicoReinforcement(
          currentPlayer.id,
          game.territories,
          TERRITORIES
        );
        if (!decision) return;
        const qty = game.placementLeftThisTurn;
        const targetSt = game.territories[decision.territoryId];
        const nextTerr = {
          ...game.territories,
          [decision.territoryId]: { ...targetSt, armies: targetSt.armies + qty },
        };
        const nextInitLeft = {
          ...game.initialArmiesLeft,
          [currentPlayer.id]: Math.max(0, (game.initialArmiesLeft[currentPlayer.id] ?? 0) - qty),
        };
        tabletopSound.playTokenPlace();
        const nextState = advancePlacementOrStartGame({
          ...game,
          territories: nextTerr,
          initialArmiesLeft: nextInitLeft,
          placementLeftThisTurn: 0,
          battleLog: [
            `${currentPlayer.name} (CPU) schiera +${qty} in ${TERRITORY_MAP[decision.territoryId]?.shortName}.`,
            ...game.battleLog.slice(0, 17),
          ],
        });
        void commitGameState(nextState);
        return;
      }

      // B. Fase Rinforzo Bot (gioca Tris se ne ha uno valido, poi schiera)
      if (game.phase === 'RINFORZO') {
        const botHand = game.handsByPlayer[currentPlayer.id] || [];
        const ownedSet = new Set(getOwnedTerritories(currentPlayer.id, game.territories));
        const bestTris = findBestTrisInHand(botHand, ownedSet);

        let bonusFromTris = 0;
        let nextHands = game.handsByPlayer;
        let nextDiscard = game.discardPile;
        const extraLogs: string[] = [];

        if (bestTris) {
          bonusFromTris = bestTris.evaluation.totalBonus;
          nextHands = {
            ...game.handsByPlayer,
            [currentPlayer.id]: botHand.filter((id) => !bestTris.cardIds.includes(id)),
          };
          nextDiscard = [...game.discardPile, ...bestTris.cardIds];
          extraLogs.push(
            `${currentPlayer.name} (CPU) gioca ${bestTris.evaluation.label} (+${bonusFromTris} armate).`
          );
        }

        const totalToPlace = game.reinforcementsLeft + bonusFromTris;
        const decision = computeDeterministicRisicoReinforcement(
          currentPlayer.id,
          game.territories,
          TERRITORIES
        );
        if (!decision) {
          void finishCurrentTurn(game);
          return;
        }
        const tSt = game.territories[decision.territoryId];
        const nextTerr = {
          ...game.territories,
          [decision.territoryId]: { ...tSt, armies: tSt.armies + totalToPlace },
        };
        tabletopSound.playTokenPlace();
        void commitGameState({
          ...game,
          territories: nextTerr,
          reinforcementsLeft: 0,
          phase: 'ATTACCO',
          handsByPlayer: nextHands,
          discardPile: nextDiscard,
          battleLog: [
            `${currentPlayer.name} (CPU) schiera +${totalToPlace} armate in ${
              TERRITORY_MAP[decision.territoryId]?.shortName
            }.`,
            ...extraLogs,
            ...game.battleLog.slice(0, 15),
          ],
        });
        return;
      }

      // C. Fase Attacco Bot
      if (game.phase === 'ATTACCO') {
        const atk = computeDeterministicRisicoAttack(
          currentPlayer.id,
          game.territories,
          TERRITORIES
        );
        if (atk) {
          const srcArmies = game.territories[atk.sourceId]?.armies ?? 0;
          tabletopSound.playDiceRoll();
          void applyDiceAttackResult(game, atk.sourceId, atk.targetId, Math.min(3, srcArmies - 1));
        } else {
          void commitGameState({
            ...game,
            phase: 'MANOVRA',
          });
        }
        return;
      }

      // D. Fase Manovra Bot (1 spostamento strategico, poi fine turno)
      if (game.phase === 'MANOVRA') {
        const man = computeDeterministicRisicoManeuver(
          currentPlayer.id,
          game.territories,
          TERRITORIES
        );
        if (man) {
          const fromSt = game.territories[man.fromId];
          const toSt = game.territories[man.toId];
          const moveQty = Math.max(1, fromSt.armies - 1);
          const nextTerr = {
            ...game.territories,
            [man.fromId]: { ...fromSt, armies: 1 },
            [man.toId]: { ...toSt, armies: toSt.armies + moveQty },
          };
          void finishCurrentTurn({
            ...game,
            territories: nextTerr,
            maneuverUsed: true,
            battleLog: [
              `${currentPlayer.name} (CPU) sposta ${moveQty} armate da ${
                TERRITORY_MAP[man.fromId]?.shortName
              } a ${TERRITORY_MAP[man.toId]?.shortName}.`,
              ...game.battleLog.slice(0, 17),
            ],
          });
        } else {
          void finishCurrentTurn(game);
        }
      }
    }, 680);

    return () => window.clearTimeout(timer);
  }, [
    isOnline,
    game,
    currentPlayer,
    advancePlacementOrStartGame,
    commitGameState,
    applyDiceAttackResult,
    finishCurrentTurn,
  ]);

  // Map highlighting sets
  const { validTargets, eligibleSources } = useMemo(() => {
    const valid = new Set<string>();
    const eligible = new Set<string>();
    if (!game || !currentPlayer || !isMyTurn) return { validTargets: valid, eligibleSources: eligible };

    if (game.setupStage === 'PIAZZAMENTO' || game.phase === 'RINFORZO') {
      TERRITORIES.forEach((t) => {
        if (game.territories[t.id]?.ownerId === currentPlayer.id) eligible.add(t.id);
      });
      return { validTargets: valid, eligibleSources: eligible };
    }

    TERRITORIES.forEach((t) => {
      const st = game.territories[t.id];
      if (st?.ownerId === currentPlayer.id && st.armies >= 2) eligible.add(t.id);
    });

    if (selectedSourceId) {
      const srcDef = TERRITORY_MAP[selectedSourceId];
      srcDef?.neighbors.forEach((nId) => {
        const nSt = game.territories[nId];
        if (!nSt) return;
        if (game.phase === 'ATTACCO' && nSt.ownerId !== currentPlayer.id) valid.add(nId);
        if (game.phase === 'MANOVRA' && nSt.ownerId === currentPlayer.id) valid.add(nId);
      });
    }
    return { validTargets: valid, eligibleSources: eligible };
  }, [game, currentPlayer, isMyTurn, selectedSourceId]);

  const winnerPlayer = useMemo(
    () => activePlayers.find((p) => p.id === game?.winnerPlayerId) || null,
    [activePlayers, game?.winnerPlayerId]
  );

  const currentBreakdown = useMemo(() => {
    if (!game || !currentPlayer) return null;
    return calculateTurnReinforcements(currentPlayer.id, game.territories);
  }, [game, currentPlayer]);

  if (!game || !currentPlayer) {
    return (
      <div className="max-w-[1380px] mx-auto px-4 py-16 text-center text-stone-300 text-sm">
        Preparazione plancia cartografica WarWorld (42 territori e mazzi completi)...
      </div>
    );
  }

  const selectedSourceDef = selectedSourceId ? TERRITORY_MAP[selectedSourceId] : null;
  const selectedTargetDef = selectedTargetId ? TERRITORY_MAP[selectedTargetId] : null;
  const selectedSourceArmies = selectedSourceId ? game.territories[selectedSourceId]?.armies ?? 0 : 0;
  const selectedTargetArmies = selectedTargetId ? game.territories[selectedTargetId]?.armies ?? 0 : 0;

  const canTradeTrisNow = Boolean(
    isMyTurn &&
      viewerPlayer?.id === currentPlayer.id &&
      game.setupStage === 'GIOCO' &&
      game.phase === 'RINFORZO' &&
      !game.winnerPlayerId
  );

  const pendingConquestInfo = game.pendingConquest
    ? {
        ...game.pendingConquest,
        fromName: TERRITORY_MAP[game.pendingConquest.fromId]?.name || '',
        toName: TERRITORY_MAP[game.pendingConquest.toId]?.name || '',
      }
    : null;

  const humanLocalPlayers = activePlayers.filter((p) => !p.isBot);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Top Game HUD */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-800">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Salotto</span>
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-100">
                WarWorld · Conquista Mondiale
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  Live {onlineRoom?.roomId}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400 mt-0.5">
              <span>{game.setupStage === 'PIAZZAMENTO' ? 'Schieramento Iniziale' : `Round ${game.roundNumber}`}</span>
              <span aria-hidden="true">·</span>
              <span>42 Territori &amp; 6 Continenti</span>
              <span aria-hidden="true">·</span>
              <span>Dadi 3 vs 3</span>
              <span aria-hidden="true">·</span>
              <span>44 Carte &amp; 14 Obiettivi</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Phase Stepper (visible during main game) */}
          {game.setupStage === 'GIOCO' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-900 border border-stone-800 text-xs">
              {(['RINFORZO', 'ATTACCO', 'MANOVRA'] as TurnPhase[]).map((pName, idx) => {
                const blockedByReinforce =
                  pName !== 'RINFORZO' &&
                  game.phase === 'RINFORZO' &&
                  (game.reinforcementsLeft > 0 || mustTradeTris);
                const disabled =
                  !isMyTurn ||
                  Boolean(game.pendingConquest) ||
                  isRollingDice ||
                  (pName === 'RINFORZO' && game.phase !== 'RINFORZO') ||
                  (pName === 'ATTACCO' && game.phase === 'MANOVRA') ||
                  blockedByReinforce;

                return (
                  <button
                    key={pName}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (disabled) return;
                      setSelectedSourceId(null);
                      setSelectedTargetId(null);
                      void commitGameState({ ...game, phase: pName });
                    }}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                      game.phase === pName
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {idx + 1}. {pName === 'MANOVRA' ? 'SPOSTAMENTO' : pName}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowRulesModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-amber-500/50 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Regole</span>
          </button>

          <button
            type="button"
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva audio' : 'Disattiva audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              type="button"
              onClick={() => void initMatch()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuova Partita</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Phone Personal Identity Bar in Online Mode */}
      {isOnline && viewerPlayer && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs ${
            isMyTurn
              ? 'bg-emerald-950/45 border-emerald-500/70 text-emerald-100'
              : 'bg-[#161c18] border-stone-800 text-stone-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`w-3 h-3 rounded-full shrink-0 ${
                ARMY_COLOR_TOKENS[viewerPlayer.color].dot
              }`}
            />
            <span className="font-semibold text-stone-100">
              Il tuo telefono: {viewerPlayer.name}
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="text-stone-300">
              Armate {ARMY_COLOR_TOKENS[viewerPlayer.color].name}
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300 font-semibold">
              {viewerOwnedSet.size} terr.
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-stone-200">
              {viewerHand.length} {viewerHand.length === 1 ? 'carta privata' : 'carte private'}
            </span>
          </div>
          <div className="font-mono-num font-bold text-xs">
            {game.winnerPlayerId
              ? `Vince ${winnerPlayer?.name}`
              : isMyTurn
              ? 'È IL TUO TURNO · GIOCA DAL TUO TELEFONO'
              : `In attesa di ${currentPlayer.name}...`}
          </div>
        </div>
      )}

      {/* Main Tactical Layout: 8 cols Parchment Map + 4 cols Dice Tray & Private Desk */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Turn Action Bar + Illustrated 42-Territory Map + Commanders Roster */}
        <div className="xl:col-span-8 space-y-5">
          {/* Active Turn Guidance Strip */}
          <div className="rounded-xl wood-walnut-frame p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#14100d] border border-stone-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`px-2.5 py-1 rounded text-xs font-bold whitespace-nowrap ${
                    ARMY_COLOR_TOKENS[currentPlayer.color].badge
                  }`}
                >
                  {currentPlayer.name}
                  {currentPlayer.isBot ? ' (CPU)' : ''}
                </span>
                <span className="text-xs text-stone-200">
                  {game.winnerPlayerId
                    ? `Partita conclusa — Vince ${winnerPlayer?.name}!`
                    : !isMyTurn
                    ? `In attesa delle mosse di ${currentPlayer.name}...`
                    : game.setupStage === 'PIAZZAMENTO'
                    ? `Schieramento: piazza ${game.placementLeftThisTurn} armate (rimaste in riserva: ${
                        game.initialArmiesLeft[currentPlayer.id] ?? 0
                      })`
                    : game.pendingConquest
                    ? `Conquista riuscita! Scegli quante armate avanzare nel vassoio dadi.`
                    : game.phase === 'RINFORZO'
                    ? `Fase 1 · Rinforzo: ${game.reinforcementsLeft} armate da schierare${
                        mustTradeTris ? ' (gioca un Tris obbligatorio!)' : ''
                      }`
                    : game.phase === 'ATTACCO'
                    ? `Fase 2 · Attacco: clicca un tuo territorio (2+ armate) e poi un nemico confinante`
                    : `Fase 3 · Spostamento Strategico (1 solo): seleziona origine e destinazione alleata confinante`}
                </span>
              </div>

              {/* Phase-Specific Quick Controls */}
              {isMyTurn && !game.winnerPlayerId && (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Stepper +1 / +3 / Tutte durante Piazzamento o Rinforzo */}
                  {(game.setupStage === 'PIAZZAMENTO' ||
                    (game.phase === 'RINFORZO' && game.reinforcementsLeft > 0)) && (
                    <div className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded-lg p-0.5 text-[11px]">
                      {[1, 3, 5].map((step) => (
                        <button
                          key={step}
                          type="button"
                          onClick={() => setDeployStep(step)}
                          className={`px-2 py-1 rounded font-mono-num font-bold cursor-pointer ${
                            deployStep === step
                              ? 'bg-amber-500 text-stone-950'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          +{step}
                        </button>
                      ))}
                    </div>
                  )}

                  {game.setupStage === 'PIAZZAMENTO' && isHost && (
                    <button
                      type="button"
                      onClick={() => void handleAutoFinishSetup()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Completa Schieramento Auto</span>
                    </button>
                  )}

                  {game.setupStage === 'GIOCO' &&
                    game.phase === 'RINFORZO' &&
                    game.reinforcementsLeft === 0 &&
                    !mustTradeTris && (
                      <button
                        type="button"
                        onClick={() => void commitGameState({ ...game, phase: 'ATTACCO' })}
                        className="px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Passa ad Attacco
                      </button>
                    )}

                  {game.setupStage === 'GIOCO' && game.phase === 'ATTACCO' && !game.pendingConquest && (
                    <button
                      type="button"
                      disabled={isRollingDice}
                      onClick={() => {
                        setSelectedSourceId(null);
                        setSelectedTargetId(null);
                        void commitGameState({ ...game, phase: 'MANOVRA' });
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Spostamento</span>
                    </button>
                  )}

                  {game.setupStage === 'GIOCO' &&
                    (game.phase === 'ATTACCO' || game.phase === 'MANOVRA') &&
                    !game.pendingConquest && (
                      <button
                        type="button"
                        disabled={isRollingDice}
                        onClick={() => void finishCurrentTurn()}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg brass-plaque text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Fine Turno</span>
                      </button>
                    )}
                </div>
              )}
            </div>

            {/* Strategic Maneuver Bar when 2 adjacent friendly territories are selected in MANOVRA */}
            {isMyTurn &&
              game.setupStage === 'GIOCO' &&
              game.phase === 'MANOVRA' &&
              selectedSourceDef &&
              selectedTargetDef && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-emerald-950/45 border border-emerald-600/50 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-emerald-100">
                    <span>
                      Spostamento Strategico:{' '}
                      <strong className="text-amber-300">{selectedSourceDef.name}</strong> →{' '}
                      <strong className="text-emerald-300">{selectedTargetDef.name}</strong>
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, selectedSourceArmies - 1)}
                      value={maneuverAmount}
                      onChange={(e) => setManeuverAmount(Number(e.target.value))}
                      className="w-28 accent-emerald-400 cursor-pointer"
                    />
                    <span className="font-mono-num font-bold text-amber-300">
                      {maneuverAmount} {maneuverAmount === 1 ? 'armata' : 'armate'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleConfirmStrategicManeuver()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Sposta e Chiudi Turno</span>
                  </button>
                </div>
              )}

            {/* Illustrated 42-Territory Vintage Parchment World Map */}
            <RisikoMapBoard
              territories={game.territories}
              players={activePlayers}
              currentPlayerId={currentPlayer.id}
              isInteractive={isMyTurn && !isRollingDice && !game.pendingConquest}
              phaseLabel={game.setupStage === 'PIAZZAMENTO' ? 'PIAZZAMENTO' : game.phase}
              selectedSourceId={selectedSourceId}
              selectedTargetId={selectedTargetId}
              validTargets={validTargets}
              eligibleSources={eligibleSources}
              lastBattleIds={
                game.lastCombat
                  ? {
                      fromId: game.lastCombat.fromTerritoryId,
                      toId: game.lastCombat.toTerritoryId,
                    }
                  : null
              }
              onTerritoryClick={(tDef) => void handleTerritoryClick(tDef)}
            />
          </div>

          {/* Commanders Table Roster (Strictly NO opponent card contents shown — only counts!) */}
          <div className="rounded-xl bg-[#161c18] border border-stone-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-800">
              <h2 className="text-base font-display font-bold text-stone-100">
                Stato Maggiore dei Comandanti
              </h2>
              {currentBreakdown && game.setupStage === 'GIOCO' && (
                <span className="text-xs text-stone-400 font-mono-num">
                  Rinforzo base di {currentPlayer.name}: +{currentBreakdown.territoryBonus} terr.
                  {currentBreakdown.continentBonuses.length > 0 &&
                    ` + ${currentBreakdown.continentBonuses
                      .map((b) => `${b.continent.name} +${b.bonus}`)
                      .join(', ')}`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activePlayers.map((p, idx) => {
                const owned = getOwnedTerritories(p.id, game.territories);
                const totalArmies = owned.reduce(
                  (sum, id) => sum + (game.territories[id]?.armies ?? 0),
                  0
                );
                const conts = getControlledContinents(p.id, game.territories);
                const cardsCount = (game.handsByPlayer[p.id] || []).length;
                const isTurn = idx === game.currentTurnIdx % activePlayers.length;
                const isEliminated = owned.length === 0;
                const token = ARMY_COLOR_TOKENS[p.color];

                return (
                  <div
                    key={p.id}
                    className={`rounded-lg p-3 border transition-colors ${
                      isTurn
                        ? 'bg-amber-950/25 border-amber-500/60'
                        : isEliminated
                        ? 'bg-[#111512] border-stone-800/60 opacity-50'
                        : 'bg-[#121714] border-stone-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-3 h-3 rounded-full shrink-0 ${token.dot}`} />
                        <span className="text-sm font-semibold text-stone-100 truncate">
                          {p.name}
                          {p.id === currentUid ? ' (Tu)' : ''}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-num text-stone-400 shrink-0">
                        {isEliminated
                          ? 'Eliminato'
                          : isTurn
                          ? 'In turno'
                          : game.setupStage === 'PIAZZAMENTO'
                          ? `Riserva ${game.initialArmiesLeft[p.id] ?? 0}`
                          : ''}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-300 font-mono-num">
                      <span>{owned.length} terr.</span>
                      <span className="text-stone-600" aria-hidden="true">·</span>
                      <span>{totalArmies} armate</span>
                      <span className="text-stone-600" aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-300/90">
                        <Layers className="w-3 h-3" />
                        {cardsCount} {cardsCount === 1 ? 'carta' : 'carte'}
                      </span>
                    </div>

                    {conts.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-emerald-300 truncate">
                        Continenti: {conts.map((c) => `${CONTINENTS[c].name} (+${CONTINENTS[c].bonus})`).join(', ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Animated 3v3 Dice Tray + Strict Private Cards/Objectives Desk + Battle Chronicle */}
        <div className="xl:col-span-4 space-y-5">
          {/* 1. Vassoio Lancio Dadi 3 vs 3 */}
          <RisikoDiceTray
            canAttackNow={
              isMyTurn &&
              game.setupStage === 'GIOCO' &&
              game.phase === 'ATTACCO' &&
              !game.winnerPlayerId
            }
            sourceName={selectedSourceDef?.name || null}
            targetName={selectedTargetDef?.name || null}
            sourceArmies={selectedSourceArmies}
            targetArmies={selectedTargetArmies}
            chosenAttackDice={chosenAttackDice}
            onChangeAttackDice={setChosenAttackDice}
            isRolling={isRollingDice}
            onRollAttack={handleRollAttack}
            lastCombat={game.lastCombat}
            combatSeq={game.combatSeq}
            pendingConquest={pendingConquestInfo}
            isMyTurn={isMyTurn}
            onConfirmConquestMove={(qty) => void handleConfirmConquestMove(qty)}
          />

          {/* Local pass-and-play seat switcher (strictly hidden behind privacy curtain when switched) */}
          {!isOnline && humanLocalPlayers.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#141916] border border-stone-800 text-xs">
              <span className="text-stone-400">Mano privata di:</span>
              <div className="flex flex-wrap items-center gap-1">
                {humanLocalPlayers.map((hp) => (
                  <button
                    key={hp.id}
                    type="button"
                    onClick={() => {
                      if (hp.id !== viewerPlayer?.id) {
                        setDeskRevealed(false);
                        setSelectedCardIds([]);
                        setLocalViewerId(hp.id);
                      }
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                      viewerPlayer?.id === hp.id
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-900 text-stone-300 hover:text-white'
                    }`}
                  >
                    {hp.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. Mano Privata Carte Territorio & Carta Obiettivo Segreto */}
          <RisikoPrivateDesk
            viewerPlayer={viewerPlayer}
            isOnline={isOnline}
            isMyTurn={isMyTurn && viewerPlayer?.id === currentPlayer.id}
            canTradeTrisNow={canTradeTrisNow}
            mustTradeTris={mustTradeTris && viewerPlayer?.id === currentPlayer.id}
            handCardIds={viewerHand}
            ownedTerritoryIds={viewerOwnedSet}
            selectedCardIds={selectedCardIds}
            onToggleSelectCard={(cardId) => {
              setSelectedCardIds((prev) =>
                prev.includes(cardId)
                  ? prev.filter((id) => id !== cardId)
                  : prev.length < 3
                  ? [...prev, cardId]
                  : [...prev.slice(1), cardId]
              );
            }}
            onSelectCardSet={(ids) => setSelectedCardIds(ids)}
            onPlayTris={(ids) => void handlePlayTris(ids)}
            deckRemaining={game.deck.length}
            discardCount={game.discardPile.length}
            conqueredThisTurn={game.conqueredThisTurn}
            objectiveTitle={viewerObjective.title}
            objectiveDescription={viewerObjective.description}
            objectiveProgress={viewerObjective.progressText}
            objectiveFulfilled={viewerObjective.fulfilled}
            objectiveFallback24={viewerObjective.isFallback24}
            isRevealed={deskRevealed}
            onToggleReveal={() => {
              tabletopSound.playCardFlip();
              setDeskRevealed((prev) => !prev);
            }}
            onClaimObjectiveVictory={() => void handleClaimObjectiveVictory()}
            hasWinner={Boolean(game.winnerPlayerId)}
          />

          {/* 3. Diario di Campagna */}
          <div className="rounded-xl bg-[#161c18] border border-stone-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <h3 className="text-sm font-display font-bold text-stone-200">
                Cronaca della Campagna
              </h3>
              <span className="text-[11px] font-mono-num text-stone-500">
                Ultimi eventi
              </span>
            </div>
            <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1 text-xs text-stone-300">
              {game.battleLog.map((entry, idx) => (
                <li
                  key={idx}
                  className={`leading-relaxed pb-1.5 border-b border-stone-800/60 last:border-b-0 ${
                    idx === 0 ? 'text-amber-200 font-medium' : 'text-stone-400'
                  }`}
                >
                  {entry}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Victory Celebration Overlay with Confetti & Revealed Official Secret Objective */}
      {winnerPlayer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
            {CONFETTI_PIECES.map((c) => (
              <span
                key={c.id}
                className="animate-confetti-piece absolute top-0 w-2.5 h-4 rounded-sm"
                style={
                  {
                    left: c.left,
                    backgroundColor: c.color,
                    '--confetti-dx': c.dx,
                    '--confetti-rot': c.rot,
                    '--confetti-dur': c.dur,
                    '--confetti-delay': c.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="relative max-w-md w-full rounded-2xl wood-walnut-frame p-6 text-center space-y-4 animate-prize-pop">
            <div className="mx-auto w-14 h-14 rounded-full brass-plaque flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-mono-num text-amber-400 font-bold tracking-wider">
                VITTORIA STRATEGICA · WARWORLD
              </div>
              <h2 className="text-2xl font-display font-bold text-stone-100">
                {winnerPlayer.name} ha vinto la partita!
              </h2>
            </div>

            {game.revealedWinningObjective && (
              <div className="rounded-xl bg-[#f0e0bc] text-[#28180a] border-2 border-[#78532a] p-4 text-left space-y-1">
                <div className="text-[10px] font-mono-num font-bold text-[#754016]">
                  OBIETTIVO SEGRETO RIVELATO
                </div>
                <div className="font-display font-bold text-base">
                  {game.revealedWinningObjective.title}
                </div>
                <p className="text-xs text-[#422a14]">
                  {game.revealedWinningObjective.description}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isHost && (
                <button
                  type="button"
                  onClick={() => void initMatch()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg brass-plaque text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Nuova Partita</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBackToLobby}
                className="px-4 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium cursor-pointer"
              >
                Torna al Salotto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Rules Modal */}
      {showRulesModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowRulesModal(false)}
        >
          <div
            className="max-w-2xl w-full max-h-[86vh] overflow-y-auto rounded-2xl bg-[#181f1b] border border-stone-700 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-amber-400" />
                <h2 className="text-xl font-display font-bold text-stone-100">
                  Regolamento WarWorld
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                aria-label="Chiudi regolamento"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs text-stone-300 leading-relaxed">
              <div>
                <h3 className="text-sm font-display font-bold text-amber-300 mb-1">
                  1. Distribuzione e Schieramento Iniziale
                </h3>
                <p>
                  I 42 territori vengono distribuiti casualmente con 1 armata ciascuno. Le armate totali dipendono dal numero di giocatori (2: 40, 3: 35, 4: 30, 5: 25, 6: 20). A turno si piazzano <strong>3 armate per volta</strong> sui propri territori fino a esaurimento della riserva. Ogni giocatore riceve 1 <strong>Carta Obiettivo Segreto</strong> dal mazzo ufficiale di 14 obiettivi.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-display font-bold text-amber-300 mb-1">
                  2. Fasi del Turno · Rinforzi &amp; Carte Territorio
                </h3>
                <p>
                  All’inizio del turno ricevi <strong>Territori ÷ 3</strong> armate (minimo 3) più i bonus dei continenti controllati per intero: {CONTINENT_ORDER.map((c) => `${CONTINENTS[c].name} (+${CONTINENTS[c].bonus})`).join(', ')}.
                </p>
                <p className="mt-1">
                  Puoi giocare un <strong>Tris</strong> dal mazzo di 44 carte (42 territori + 2 Jolly): <strong>3 Cannoni +4</strong>, <strong>3 Fanti +6</strong>, <strong>3 Cavalieri +8</strong>, <strong>3 Simboli Diversi +10</strong>, <strong>Jolly + 2 uguali +12</strong>. Ogni carta di un territorio che possiedi aggiunge <strong>+2 armate extra</strong>! Con 5 o più carte lo scambio è obbligatorio.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-display font-bold text-amber-300 mb-1">
                  3. Combattimento · 3 Dadi Rossi vs 3 Dadi Blu
                </h3>
                <p>
                  L’attaccante lancia <strong>1, 2 o 3 dadi rossi</strong> (al massimo armate − 1); il difensore risponde con <strong>fino a 3 dadi blu</strong> (regola classica italiana). I dadi si ordinano dal più alto al più basso e si confrontano a coppie: <strong>in caso di parità vince sempre la difesa</strong>. Conquistando un territorio si spostano almeno tante armate quanti i dadi usati nell’attacco vincente.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-display font-bold text-amber-300 mb-1">
                  4. Spostamento Strategico, Pesca Carta e Vittoria
                </h3>
                <p>
                  A fine turno puoi effettuare <strong>un solo spostamento strategico</strong> di quante armate vuoi (lasciandone almeno 1) verso un territorio alleato confinante. Se nel turno hai conquistato almeno 1 territorio, peschi <strong>1 carta coperta</strong> dal mazzo. Quando completi il tuo Obiettivo Segreto, clicca <strong>Rivela Obiettivo e Vinci!</strong> nella tua mano privata.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
