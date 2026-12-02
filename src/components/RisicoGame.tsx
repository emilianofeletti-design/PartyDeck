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
  Dices,
  Users,
  ScrollText,
  Zap,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc, OnlineSecretDoc } from '../services/roomService';
import {
  computeDeterministicRisicoReinforcement,
  computeDeterministicRisicoAttack,
  computeDeterministicConquestAdvance,
  computeDeterministicRisicoManeuver,
  RisicoBotObjectiveGoal,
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
import { MobileCollapsible } from './MobileCollapsible';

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

// Strictly <= 23 top-level keys (well below Firestore's 30-key limit)
interface RisikoState {
  kind: 'RISICO';
  setupStage: SetupStage;
  territories: Record<string, TerritoryState>;
  initialArmiesLeft: Record<string, number>;
  placementLeftThisTurn: number;
  startingTurnIdx: number;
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

  // Sorteggio del primo giocatore (regola ufficiale: elimina il vantaggio sistematico del posto 1)
  const startingTurnIdx = Math.floor(Math.random() * playerCount);

  // Distribuzione ufficiale delle 42 carte territorio a partire dal primo giocatore sorteggiato
  shuffledTerrs.forEach((t, idx) => {
    const owner = activePlayers[(startingTurnIdx + idx) % playerCount];
    territories[t.id] = { ownerId: owner.id, armies: 1 };
    initialArmiesLeft[owner.id] = Math.max(0, (initialArmiesLeft[owner.id] ?? startingPerPlayer) - 1);
  });

  // Mazzo 44 carte territorio mescolato (42 territori + 2 Jolly)
  const deck = shuffleArray(TERRITORY_CARDS.map((c) => c.id));

  // Mazzo 14 Obiettivi Ufficiali mescolato: 1 segreto per giocatore
  // Regola bilanciamento 2 giocatori: con 21 territori iniziali a testa, assegna solo i 6 obiettivi Continentali
  // (evita vittorie istantanee al Turno 0 con 18 Presidiati o 24 Territori).
  // Con 3-6 giocatori usa il mazzo completo filtrando i "Distruggi Colore" ai colori presenti al tavolo.
  const activeColorSet = new Set(activePlayers.map((p) => p.color));
  const preferredPool =
    playerCount <= 2
      ? OFFICIAL_OBJECTIVES.filter((obj) => obj.kind === 'CONTINENTS')
      : OFFICIAL_OBJECTIVES.filter(
          (obj) => obj.kind !== 'DESTROY_COLOR' || (obj.targetColor && activeColorSet.has(obj.targetColor))
        );
  const shuffledObjectives = shuffleArray(preferredPool);
  const dealtObjectives: Record<string, string> = {};
  const usedObjIds = new Set<string>();

  activePlayers.forEach((p) => {
    const pick =
      shuffledObjectives.find((o) => {
        if (usedObjIds.has(o.id)) return false;
        if (o.kind === 'DESTROY_COLOR' && o.targetColor === p.color) return false;
        // In 2P evita obiettivi continentali di cui il giocatore possiede già >60% dei territori al turno 0
        if (playerCount <= 2 && o.kind === 'CONTINENTS' && o.requiredContinents) {
          const reqTerrs = TERRITORIES.filter((t) => o.requiredContinents!.includes(t.continent));
          const alreadyOwned = reqTerrs.filter((t) => territories[t.id]?.ownerId === p.id).length;
          if (reqTerrs.length > 0 && alreadyOwned / reqTerrs.length > 0.6) {
            return false;
          }
        }
        return true;
      }) ||
      shuffledObjectives.find(
        (o) => !usedObjIds.has(o.id) && !(o.kind === 'DESTROY_COLOR' && o.targetColor === p.color)
      ) ||
      shuffledObjectives.find((o) => !usedObjIds.has(o.id)) ||
      OFFICIAL_OBJECTIVES[0];
    usedObjIds.add(pick.id);
    dealtObjectives[p.id] = pick.id;
  });

  const firstPlayer = activePlayers[startingTurnIdx];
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
    startingTurnIdx,
    currentTurnIdx: startingTurnIdx,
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
      `Nuova partita WarWorld: 42 territori distribuiti (${startingPerPlayer} armate a testa). Sorteggio: inizia ${firstPlayer.name}!`,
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

function buildBotObjectiveGoal(
  objectiveId: string | undefined,
  botId: string,
  players: TablePlayer[],
  eliminatedBy: Record<string, string>
): RisicoBotObjectiveGoal | undefined {
  if (!objectiveId) return undefined;
  const obj = OBJECTIVE_MAP[objectiveId];
  if (!obj) return undefined;

  if (obj.kind === 'DESTROY_COLOR') {
    const targetPlayer = players.find((p) => p.color === obj.targetColor);
    const needsFallback =
      !targetPlayer ||
      targetPlayer.id === botId ||
      Boolean(eliminatedBy[targetPlayer.id] && eliminatedBy[targetPlayer.id] !== botId);
    if (needsFallback) {
      return { kind: 'TERRITORIES', minTerritories: 24, minArmiesPerTerritory: 1 };
    }
    return { kind: 'DESTROY_COLOR', targetPlayerId: targetPlayer.id };
  }

  return {
    kind: obj.kind,
    requiredContinents: obj.requiredContinents,
    plusAnyThirdContinent: obj.plusAnyThirdContinent,
    minTerritories: obj.minTerritories,
    minArmiesPerTerritory: obj.minArmiesPerTerritory,
  };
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

  // Regola App: 1 singolo giocatore per telefono (identità bloccata a questo dispositivo)
  const myPhonePlayerId = useMemo(() => {
    if (isOnline) return currentUid || null;
    const firstHuman = players.slice(0, 6).find((p) => !p.isBot);
    return firstHuman?.id ?? players[0]?.id ?? null;
  }, [isOnline, currentUid, players]);

  const activePlayers = useMemo(
    () =>
      players.slice(0, 6).map((p) =>
        isOnline ? p : { ...p, isBot: p.id !== myPhonePlayerId }
      ),
    [players, isOnline, myPhonePlayerId]
  );

  const [game, setGame] = useState<RisikoState | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [chosenAttackDice, setChosenAttackDice] = useState<number>(3);
  const [isRollingDice, setIsRollingDice] = useState<boolean>(false);
  const [deployStep, setDeployStep] = useState<number>(1);
  const [maneuverAmount, setManeuverAmount] = useState<number>(1);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [deskRevealed, setDeskRevealed] = useState<boolean>(true);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [fullscreenConquestCount, setFullscreenConquestCount] = useState<number>(1);
  const [mobileDicePopupOpen, setMobileDicePopupOpen] = useState<boolean>(false);
  const [mobileDeskPopupOpen, setMobileDeskPopupOpen] = useState<boolean>(false);
  const [botSpeed, setBotSpeed] = useState<'NORMAL' | 'FAST' | 'TURBO'>('FAST');
  const rollTimeoutRef = useRef<number | null>(null);
  const prevSourceIdRef = useRef<string | null>(null);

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
    setDeskRevealed(true);

    const { state, dealtObjectives } = buildInitialRisikoState(activePlayers, isOnline);
    setGame(state);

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

  // Regola App: 1 singolo giocatore per telefono (questo dispositivo vede e controlla SOLO myPhonePlayerId)
  const viewerPlayer = useMemo(
    () => activePlayers.find((p) => p.id === myPhonePlayerId) || null,
    [activePlayers, myPhonePlayerId]
  );

  // Reset selezione territori al cambio turno
  const prevTurnIdxRef = useRef<number | null>(null);
  useEffect(() => {
    if (!game) return;
    if (prevTurnIdxRef.current !== null && prevTurnIdxRef.current !== game.currentTurnIdx) {
      setSelectedSourceId(null);
      setSelectedTargetId(null);
      setSelectedCardIds([]);
    }
    prevTurnIdxRef.current = game.currentTurnIdx;
  }, [game?.currentTurnIdx, game]);

  const isMyTurn = Boolean(
    game &&
      currentPlayer &&
      !game.winnerPlayerId &&
      currentPlayer.id === myPhonePlayerId
  );

  // Sync chosenAttackDice: default to maxDice (up to 3) when picking a new source territory, and clamp after combat losses
  useEffect(() => {
    if (!game || !selectedSourceId) {
      prevSourceIdRef.current = null;
      return;
    }
    const srcArmies = game.territories[selectedSourceId]?.armies ?? 0;
    const maxDice = Math.max(1, Math.min(3, srcArmies - 1));
    if (prevSourceIdRef.current !== selectedSourceId) {
      prevSourceIdRef.current = selectedSourceId;
      setChosenAttackDice(maxDice);
    } else {
      setChosenAttackDice((prev) => Math.min(maxDice, Math.max(1, prev)));
    }
  }, [game, selectedSourceId]);

  // Sync fullscreenConquestCount when pendingConquest appears
  useEffect(() => {
    if (game?.pendingConquest) {
      setFullscreenConquestCount(game.pendingConquest.maxArmies);
    }
  }, [game?.pendingConquest]);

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

  const viewerBestTris = useMemo(
    () => findBestTrisInHand(viewerHand, viewerOwnedSet),
    [viewerHand, viewerOwnedSet]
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
        const startIdx = (base.startingTurnIdx ?? 0) % activePlayers.length;
        const firstPlayer = activePlayers[startIdx];
        const breakdown = calculateTurnReinforcements(firstPlayer.id, base.territories);
        return {
          ...base,
          setupStage: 'GIOCO',
          currentTurnIdx: startIdx,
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
          const n = activePlayers.length;
          const startIdx = (g.startingTurnIdx ?? 0) % n;
          const curRel = (g.currentTurnIdx - startIdx + n) % n;
          const nextRel = (nextIdx - startIdx + n) % n;
          const nextRound = nextRel <= curRel ? g.roundNumber + 1 : g.roundNumber;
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
      let nextDiscard = [...currentState.discardPile];
      const nextEliminatedBy = { ...currentState.eliminatedBy };
      let nextPhase: TurnPhase = currentState.phase;
      const extraLogs: string[] = [];

      if (remDef <= 0) {
        conquered = true;
        tabletopSound.playBellChime();
        const minMove = Math.min(safeAtkDice, Math.max(1, remAtk - 1));
        const maxMove = Math.max(1, remAtk - 1);

        if (minMove === maxMove || attacker.isBot) {
          // Spostamento diretto: per il Bot usa splitting tattico obiettivo-consapevole
          const botGoal = attacker.isBot
            ? buildBotObjectiveGoal(
                currentState.localObjectives[attacker.id],
                attacker.id,
                activePlayers,
                nextEliminatedBy
              )
            : undefined;
          const moveQty = attacker.isBot
            ? computeDeterministicConquestAdvance(
                attacker.id,
                sourceId,
                targetId,
                remAtk,
                minMove,
                maxMove,
                nextTerritories,
                TERRITORIES,
                botGoal
              )
            : minMove;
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

            // Regola ufficiale: se ereditando le carte superi o raggiungi 5 carte a metà turno, scambio Tris immediato!
            if (attacker.isBot) {
              const ownedSet = new Set(getOwnedTerritories(attacker.id, nextTerritories));
              while ((nextHands[attacker.id] || []).length >= 5) {
                const bestTris = findBestTrisInHand(nextHands[attacker.id], ownedSet);
                if (!bestTris) break;
                const bonus = bestTris.evaluation.totalBonus;
                nextHands[attacker.id] = nextHands[attacker.id].filter(
                  (id) => !bestTris.cardIds.includes(id)
                );
                nextDiscard = [...nextDiscard, ...bestTris.cardIds];
                const curTarget = nextTerritories[targetId];
                nextTerritories[targetId] = {
                  ...curTarget,
                  armies: curTarget.armies + bonus,
                };
                extraLogs.push(
                  `${attacker.name} (CPU) eredita ${lootCards.length} carte da ${defender.name} e gioca subito ${bestTris.evaluation.label} (+${bonus} armate in ${trgDef.shortName})!`
                );
              }
            } else if ((nextHands[attacker.id] || []).length >= 5) {
              if (!pendingConquest) {
                nextPhase = 'RINFORZO';
              }
              extraLogs.push(
                `${attacker.name} eredita ${lootCards.length} carte da ${defender.name} (${nextHands[attacker.id].length} carte in mano): scambia subito un Tris e schiera i rinforzi prima di proseguire l'attacco!`
              );
            } else {
              extraLogs.push(
                `${attacker.name} eredita ${lootCards.length} ${lootCards.length === 1 ? 'carta' : 'carte'} territorio da ${defender.name}!`
              );
            }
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
        phase: winnerPlayerId ? currentState.phase : nextPhase,
        conqueredThisTurn: currentState.conqueredThisTurn || conquered,
        pendingConquest: winnerPlayerId ? null : pendingConquest,
        lastCombat: combatResult,
        combatSeq: currentState.combatSeq + 1,
        handsByPlayer: nextHands,
        discardPile: nextDiscard,
        eliminatedBy: nextEliminatedBy,
        winnerPlayerId,
        revealedWinningObjective,
        battleLog: [...extraLogs, logMsg, ...currentState.battleLog].slice(0, 18),
      };

      if (!attacker.isBot) {
        if (conquered) {
          setSelectedTargetId(null);
          if (!pendingConquest) {
            if (nextPhase === 'ATTACCO' && (nextTerritories[targetId]?.armies ?? 0) >= 2) {
              setSelectedSourceId(targetId);
            } else {
              setSelectedSourceId(null);
            }
          }
        } else if (remAtk < 2) {
          // Il territorio attaccante è rimasto con 1 sola armata e non può più attaccare
          setSelectedSourceId(null);
          setSelectedTargetId(null);
        }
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

  // Assalto Rapido (Blitz): esegue round dadi ufficiali 3vs3 in sequenza fino a conquista o esaurimento armate
  const handleBlitzAttack = useCallback(async () => {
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
    const srcInit = game.territories[selectedSourceId];
    const trgInit = game.territories[selectedTargetId];
    if (!srcInit || !trgInit || srcInit.armies < 2 || trgInit.ownerId === srcInit.ownerId) return;

    const srcDef = TERRITORY_MAP[selectedSourceId];
    const trgDef = TERRITORY_MAP[selectedTargetId];
    const attacker = activePlayers.find((p) => p.id === srcInit.ownerId)!;
    const defender = activePlayers.find((p) => p.id === trgInit.ownerId)!;

    let remAtk = srcInit.armies;
    let remDef = trgInit.armies;
    let totalAtkLosses = 0;
    let totalDefLosses = 0;
    let roundsFought = 0;
    let lastAtkDiceCount = 1;
    let lastResolved = resolveOfficialDiceCombat([1], [1]);

    while (remAtk >= 2 && remDef > 0 && roundsFought < 80) {
      roundsFought += 1;
      lastAtkDiceCount = Math.max(1, Math.min(3, remAtk - 1));
      const defDiceCount = Math.max(1, Math.min(3, remDef));
      const rawAtk = Array.from({ length: lastAtkDiceCount }, () => Math.floor(Math.random() * 6) + 1);
      const rawDef = Array.from({ length: defDiceCount }, () => Math.floor(Math.random() * 6) + 1);
      lastResolved = resolveOfficialDiceCombat(rawAtk, rawDef);
      remAtk -= lastResolved.attackerLosses;
      remDef -= lastResolved.defenderLosses;
      totalAtkLosses += lastResolved.attackerLosses;
      totalDefLosses += lastResolved.defenderLosses;
    }

    const nextTerritories = { ...game.territories };
    const nextHands = { ...game.handsByPlayer };
    const nextEliminatedBy = { ...game.eliminatedBy };
    let conquered = false;
    let eliminatedDefender = false;
    let pendingConquest: PendingConquest | null = null;
    let nextPhase: TurnPhase = game.phase;
    const extraLogs: string[] = [];

    if (remDef <= 0) {
      conquered = true;
      tabletopSound.playBellChime();
      const minMove = Math.min(lastAtkDiceCount, Math.max(1, remAtk - 1));
      const maxMove = Math.max(1, remAtk - 1);

      nextTerritories[selectedSourceId] = { ...srcInit, armies: remAtk - minMove };
      nextTerritories[selectedTargetId] = { ownerId: srcInit.ownerId, armies: minMove };
      if (minMove < maxMove) {
        pendingConquest = {
          fromId: selectedSourceId,
          toId: selectedTargetId,
          minArmies: minMove,
          maxArmies: maxMove,
        };
      }

      const defenderLeft = getOwnedTerritories(defender.id, nextTerritories).length;
      if (defenderLeft === 0) {
        eliminatedDefender = true;
        nextEliminatedBy[defender.id] = attacker.id;
        const lootCards = nextHands[defender.id] || [];
        if (lootCards.length > 0) {
          nextHands[attacker.id] = [...(nextHands[attacker.id] || []), ...lootCards];
          nextHands[defender.id] = [];
          if ((nextHands[attacker.id] || []).length >= 5) {
            if (!pendingConquest) nextPhase = 'RINFORZO';
            extraLogs.push(
              `${attacker.name} eredita ${lootCards.length} carte da ${defender.name} (${nextHands[attacker.id].length} carte): scambia un Tris prima di continuare!`
            );
          } else {
            extraLogs.push(
              `${attacker.name} eredita ${lootCards.length} ${lootCards.length === 1 ? 'carta' : 'carte'} da ${defender.name}!`
            );
          }
        }
      }
    } else {
      tabletopSound.playDiceRoll();
      nextTerritories[selectedSourceId] = { ...srcInit, armies: remAtk };
      nextTerritories[selectedTargetId] = { ...trgInit, armies: remDef };
    }

    const combatResult: DiceCombatResult = {
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerName: attacker.name,
      defenderName: defender.name,
      attackerColor: attacker.color,
      defenderColor: defender.color,
      fromTerritoryId: selectedSourceId,
      toTerritoryId: selectedTargetId,
      fromTerritoryName: srcDef.name,
      toTerritoryName: trgDef.name,
      attackDice: lastResolved.attackDice,
      defenseDice: lastResolved.defenseDice,
      pairs: lastResolved.pairs,
      attackerLosses: totalAtkLosses,
      defenderLosses: totalDefLosses,
      conquered,
      eliminatedDefender,
    };

    let winnerPlayerId = game.winnerPlayerId;
    let revealedWinningObjective = game.revealedWinningObjective;
    if (getOwnedTerritories(attacker.id, nextTerritories).length === TERRITORIES.length) {
      winnerPlayerId = attacker.id;
      revealedWinningObjective = {
        id: 'total_world',
        title: 'Dominio Mondiale Totale',
        description: 'Conquista completa di tutti i 42 territori della mappa!',
      };
      tabletopSound.playPrizeFanfare();
      onRecordWin(attacker.id);
    }

    const blitzLog = conquered
      ? `BLITZ (${roundsFought} round): ${attacker.name} CONQUISTA ${trgDef.name}! (-${totalAtkLosses} Att, -${totalDefLosses} Dif)${
          eliminatedDefender ? ` · ${defender.name} ELIMINATO!` : ''
        }`
      : `BLITZ (${roundsFought} round): ${srcDef.shortName} respinto da ${trgDef.shortName} (-${totalAtkLosses} Att, -${totalDefLosses} Dif).`;

    const nextState: RisikoState = {
      ...game,
      territories: nextTerritories,
      phase: winnerPlayerId ? game.phase : nextPhase,
      conqueredThisTurn: game.conqueredThisTurn || conquered,
      pendingConquest: winnerPlayerId ? null : pendingConquest,
      lastCombat: combatResult,
      combatSeq: game.combatSeq + 1,
      handsByPlayer: nextHands,
      eliminatedBy: nextEliminatedBy,
      winnerPlayerId,
      revealedWinningObjective,
      battleLog: [...extraLogs, blitzLog, ...game.battleLog].slice(0, 18),
    };

    if (conquered) {
      setSelectedTargetId(null);
      if (!pendingConquest) {
        if (nextPhase === 'ATTACCO' && (nextTerritories[selectedTargetId]?.armies ?? 0) >= 2) {
          setSelectedSourceId(selectedTargetId);
        } else {
          setSelectedSourceId(null);
        }
      }
    } else if (remAtk < 2) {
      setSelectedSourceId(null);
      setSelectedTargetId(null);
    }

    await commitGameState(nextState);
  }, [game, isMyTurn, isRollingDice, selectedSourceId, selectedTargetId, activePlayers, onRecordWin, commitGameState]);

  // Conferma Avanzata Post-Conquista
  const handleConfirmConquestMove = useCallback(
    async (desiredTotalInTarget: number) => {
      if (!game || !game.pendingConquest || !isMyTurn || !currentPlayer) return;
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

      // Se l'attaccante ha ereditato carte raggiungendo 5+ carte in mano, passa in RINFORZO per scambiare subito il Tris!
      const attackerCardsCount = (game.handsByPlayer[currentPlayer.id] || []).length;
      const forceMidTurnTris = attackerCardsCount >= 5;

      const nextState: RisikoState = {
        ...game,
        territories: nextTerr,
        phase: forceMidTurnTris ? 'RINFORZO' : game.phase,
        pendingConquest: null,
        battleLog: [
          `Avanzata confermata: ${clamped} armate schierate in ${TERRITORY_MAP[toId]?.name}.${
            forceMidTurnTris ? ' Scambia ora il Tris obbligatorio (5+ carte)!' : ''
          }`,
          ...game.battleLog.slice(0, 17),
        ],
      };
      if (!forceMidTurnTris && clamped >= 2) {
        setSelectedSourceId(toId);
      } else {
        setSelectedSourceId(null);
      }
      setSelectedTargetId(null);
      await commitGameState(nextState);
    },
    [game, isMyTurn, currentPlayer, commitGameState]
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

    // Verifica se questo spostamento ha appena completato l'obiettivo segreto (es. 18 Territori Presidiati!):
    // in tal caso resta sul turno così il giocatore può premere "Rivela Obiettivo e Vinci!"
    const postManeuverStatus = viewerObjective.id
      ? checkObjectiveStatus(
          viewerObjective.id,
          currentPlayer.id,
          activePlayers,
          nextTerr,
          game.eliminatedBy
        )
      : { fulfilled: false };

    if (postManeuverStatus.fulfilled) {
      setSelectedSourceId(null);
      setSelectedTargetId(null);
      await commitGameState(movedState);
      return;
    }

    await finishCurrentTurn(movedState);
  }, [
    game,
    currentPlayer,
    isMyTurn,
    selectedSourceId,
    selectedTargetId,
    maneuverAmount,
    viewerObjective.id,
    activePlayers,
    commitGameState,
    finishCurrentTurn,
  ]);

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
          if (selectedSourceId === tDef.id) {
            setSelectedSourceId(null);
            setSelectedTargetId(null);
            return;
          }
          if (tState.armies < 2) return;
          setSelectedSourceId(tDef.id);
          setSelectedTargetId(null);
          return;
        }
        if (selectedSourceId) {
          if (selectedTargetId === tDef.id) {
            setSelectedTargetId(null);
            return;
          }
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

  // --- MOTORE DETERMINISTICO AUTOMA CPU (Solo Locale, Objective-Aware, Zero AI) ---
  useEffect(() => {
    if (isOnline || !game || !currentPlayer || !currentPlayer.isBot || game.winnerPlayerId) {
      return;
    }

    const checkAndCommitBotVictory = (candidateState: RisikoState): boolean => {
      const botObjId = candidateState.localObjectives[currentPlayer.id];
      const status = checkObjectiveStatus(
        botObjId,
        currentPlayer.id,
        activePlayers,
        candidateState.territories,
        candidateState.eliminatedBy
      );
      if (!status.fulfilled) return false;
      const def = OBJECTIVE_MAP[botObjId];
      tabletopSound.playPrizeFanfare();
      onRecordWin(currentPlayer.id);
      void commitGameState({
        ...candidateState,
        winnerPlayerId: currentPlayer.id,
        pendingConquest: null,
        revealedWinningObjective: def
          ? { id: def.id, title: def.title, description: def.description }
          : null,
        battleLog: [
          `VITTORIA! ${currentPlayer.name} (CPU) completa l'obiettivo segreto "${def?.title || 'Obiettivo'}"!`,
          ...candidateState.battleLog.slice(0, 17),
        ],
      });
      return true;
    };

    const botGoal = buildBotObjectiveGoal(
      game.localObjectives[currentPlayer.id],
      currentPlayer.id,
      activePlayers,
      game.eliminatedBy
    );

    const botDelayMs = botSpeed === 'TURBO' ? 110 : botSpeed === 'FAST' ? 320 : 640;

    const timer = window.setTimeout(() => {
      // A. Schieramento Iniziale Bot (distribuisce le armate del turno sui fronti migliori per il proprio obiettivo)
      if (game.setupStage === 'PIAZZAMENTO') {
        const qty = game.placementLeftThisTurn;
        const nextTerr = { ...game.territories };
        const placedCounts: Record<string, number> = {};

        for (let i = 0; i < qty; i++) {
          const decision = computeDeterministicRisicoReinforcement(
            currentPlayer.id,
            nextTerr,
            TERRITORIES,
            botGoal
          );
          if (!decision) break;
          const targetSt = nextTerr[decision.territoryId];
          nextTerr[decision.territoryId] = { ...targetSt, armies: targetSt.armies + 1 };
          placedCounts[decision.territoryId] = (placedCounts[decision.territoryId] || 0) + 1;
        }

        const summaryParts = Object.entries(placedCounts).map(
          ([tId, count]) => `+${count} in ${TERRITORY_MAP[tId]?.shortName}`
        );
        if (summaryParts.length === 0) return;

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
            `${currentPlayer.name} (CPU) schiera ${summaryParts.join(', ')}.`,
            ...game.battleLog.slice(0, 17),
          ],
        });
        void commitGameState(nextState);
        return;
      }

      // B. Fase Rinforzo Bot (gioca Tris se ne ha uno valido, poi distribuisce i rinforzi per l'obiettivo)
      if (game.phase === 'RINFORZO') {
        let workingHand = [...(game.handsByPlayer[currentPlayer.id] || [])];
        const ownedSet = new Set(getOwnedTerritories(currentPlayer.id, game.territories));

        let bonusFromTris = 0;
        let nextDiscard = [...game.discardPile];
        const extraLogs: string[] = [];

        while (workingHand.length >= 3) {
          const bestTris = findBestTrisInHand(workingHand, ownedSet);
          if (!bestTris) break;
          bonusFromTris += bestTris.evaluation.totalBonus;
          workingHand = workingHand.filter((id) => !bestTris.cardIds.includes(id));
          nextDiscard = [...nextDiscard, ...bestTris.cardIds];
          extraLogs.push(
            `${currentPlayer.name} (CPU) gioca ${bestTris.evaluation.label} (+${bestTris.evaluation.totalBonus} armate).`
          );
          if (workingHand.length < 5) break;
        }

        const nextHands = {
          ...game.handsByPlayer,
          [currentPlayer.id]: workingHand,
        };

        const totalToPlace = game.reinforcementsLeft + bonusFromTris;
        const nextTerr = { ...game.territories };
        const placedCounts: Record<string, number> = {};

        for (let i = 0; i < totalToPlace; i++) {
          const decision = computeDeterministicRisicoReinforcement(
            currentPlayer.id,
            nextTerr,
            TERRITORIES,
            botGoal
          );
          if (!decision) break;
          const tSt = nextTerr[decision.territoryId];
          nextTerr[decision.territoryId] = { ...tSt, armies: tSt.armies + 1 };
          placedCounts[decision.territoryId] = (placedCounts[decision.territoryId] || 0) + 1;
        }

        const summaryParts = Object.entries(placedCounts).map(
          ([tId, count]) => `+${count} in ${TERRITORY_MAP[tId]?.shortName}`
        );
        if (summaryParts.length === 0 && totalToPlace > 0) {
          void finishCurrentTurn(game);
          return;
        }

        tabletopSound.playTokenPlace();
        const postReinfState: RisikoState = {
          ...game,
          territories: nextTerr,
          reinforcementsLeft: 0,
          phase: 'ATTACCO',
          handsByPlayer: nextHands,
          discardPile: nextDiscard,
          battleLog: [
            ...(summaryParts.length > 0
              ? [`${currentPlayer.name} (CPU) rinforza: ${summaryParts.join(', ')}.`]
              : []),
            ...extraLogs,
            ...game.battleLog.slice(0, 15),
          ],
        };
        // Controllo vittoria immediata post-rinforzo (fondamentale per 18 Territori Presidiati!)
        if (checkAndCommitBotVictory(postReinfState)) return;
        void commitGameState(postReinfState);
        return;
      }

      // C. Fase Attacco Bot
      if (game.phase === 'ATTACCO') {
        const atk = computeDeterministicRisicoAttack(
          currentPlayer.id,
          game.territories,
          TERRITORIES,
          botGoal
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

      // D. Fase Manovra Bot (BFS multi-hop verso il fronte + controllo vittoria post-manovra)
      if (game.phase === 'MANOVRA') {
        const man = computeDeterministicRisicoManeuver(
          currentPlayer.id,
          game.territories,
          TERRITORIES,
          botGoal
        );
        if (man) {
          const fromSt = game.territories[man.fromId];
          const toSt = game.territories[man.toId];
          const moveQty = Math.max(1, Math.min(fromSt.armies - 1, man.amount));
          const nextTerr = {
            ...game.territories,
            [man.fromId]: { ...fromSt, armies: fromSt.armies - moveQty },
            [man.toId]: { ...toSt, armies: toSt.armies + moveQty },
          };
          const postManState: RisikoState = {
            ...game,
            territories: nextTerr,
            maneuverUsed: true,
            battleLog: [
              `${currentPlayer.name} (CPU) sposta ${moveQty} armate da ${
                TERRITORY_MAP[man.fromId]?.shortName
              } a ${TERRITORY_MAP[man.toId]?.shortName}.`,
              ...game.battleLog.slice(0, 17),
            ],
          };
          if (checkAndCommitBotVictory(postManState)) return;
          void finishCurrentTurn(postManState);
        } else {
          void finishCurrentTurn(game);
        }
      }
    }, botDelayMs);

    return () => window.clearTimeout(timer);
  }, [
    isOnline,
    game,
    currentPlayer,
    activePlayers,
    botSpeed,
    onRecordWin,
    advancePlacementOrStartGame,
    commitGameState,
    applyDiceAttackResult,
    finishCurrentTurn,
  ]);

  // Map highlighting sets (only highlight territories that actually have a legal neighbor in ATTACCO/MANOVRA)
  const { validTargets, eligibleSources, hasAnyValidManeuver } = useMemo(() => {
    const valid = new Set<string>();
    const eligible = new Set<string>();
    let maneuverAvailable = false;
    if (!game || !currentPlayer || !isMyTurn) {
      return { validTargets: valid, eligibleSources: eligible, hasAnyValidManeuver: false };
    }

    if (game.setupStage === 'PIAZZAMENTO' || game.phase === 'RINFORZO') {
      TERRITORIES.forEach((t) => {
        if (game.territories[t.id]?.ownerId === currentPlayer.id) eligible.add(t.id);
      });
      return { validTargets: valid, eligibleSources: eligible, hasAnyValidManeuver: false };
    }

    TERRITORIES.forEach((t) => {
      const st = game.territories[t.id];
      if (st?.ownerId !== currentPlayer.id || st.armies < 2) return;
      if (game.phase === 'ATTACCO') {
        const hasEnemyNeighbor = t.neighbors.some(
          (nId) => game.territories[nId]?.ownerId !== currentPlayer.id
        );
        if (hasEnemyNeighbor) eligible.add(t.id);
      } else if (game.phase === 'MANOVRA') {
        const hasFriendlyNeighbor = t.neighbors.some(
          (nId) => game.territories[nId]?.ownerId === currentPlayer.id
        );
        if (hasFriendlyNeighbor) {
          eligible.add(t.id);
          maneuverAvailable = true;
        }
      }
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
    return {
      validTargets: valid,
      eligibleSources: eligible,
      hasAnyValidManeuver: maneuverAvailable,
    };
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

  return (
    <div className="max-w-[1440px] mx-auto px-2 sm:px-6 py-2 sm:py-5 space-y-2 sm:space-y-4">
      {/* Top Game HUD */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-4 pb-2 sm:pb-3.5 border-b border-stone-800">
        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToLobby}
              className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 min-h-[38px] sm:min-h-[40px] rounded-lg bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Torna al Salotto"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Salotto</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-2xl font-display font-bold text-stone-100 truncate">
                  WarWorld
                  <span className="hidden sm:inline"> · Conquista Mondiale</span>
                </h1>
                {isOnline && (
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono-num text-emerald-400 shrink-0">
                    <Wifi className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Live </span>{onlineRoom?.roomId}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-stone-400 truncate">
                <span>{game.setupStage === 'PIAZZAMENTO' ? 'Schieramento' : `Round ${game.roundNumber}`}</span>
                <span aria-hidden="true">·</span>
                <span className="hidden sm:inline">42 Territori &amp; 6 Continenti · </span>
                <span>Dadi 3 vs 3</span>
                <span className="hidden md:inline"> · 44 Carte &amp; 14 Obiettivi</span>
              </div>
            </div>
          </div>

          {/* Mobile compact action icons */}
          <div className="flex sm:hidden items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-amber-400 cursor-pointer"
              aria-label="Regole WarWorld"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMuted(tabletopSound.toggleMute())}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-stone-300 cursor-pointer"
              aria-label={muted ? 'Attiva audio' : 'Disattiva audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() => void initMatch()}
                className="w-9 h-9 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-stone-200 cursor-pointer"
                aria-label="Nuova Partita"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {/* Phase Stepper (visible during main game) */}
          {game.setupStage === 'GIOCO' && (
            <div className="flex items-center gap-1 p-0.5 sm:p-1 rounded-lg bg-stone-900 border border-stone-800 text-xs w-full sm:w-auto justify-between sm:justify-start">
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
                    className={`flex-1 sm:flex-none px-2 sm:px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 text-[11px] sm:text-xs ${
                      game.phase === pName
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {idx + 1}. {pName === 'MANOVRA' ? 'SPOSTA' : pName}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowRulesModal(true)}
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-amber-500/50 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Regole</span>
          </button>

          <button
            type="button"
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="hidden sm:flex p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva audio' : 'Disattiva audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              type="button"
              onClick={() => void initMatch()}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuova Partita</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Phone Personal Identity Bar (1 Telefono = 1 Giocatore) */}
      {viewerPlayer && (
        <div
          className={`flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs ${
            isMyTurn
              ? 'bg-emerald-950/45 border-emerald-500/70 text-emerald-100'
              : 'bg-[#161c18] border-stone-800 text-stone-300'
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                ARMY_COLOR_TOKENS[viewerPlayer.color].dot
              }`}
            />
            <span className="font-semibold text-stone-100 truncate">
              {viewerPlayer.name} <span className="hidden sm:inline">(Questo Telefono)</span>
              <span className="sm:hidden">(Tu)</span>
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300 font-semibold shrink-0">
              {viewerOwnedSet.size} terr.
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="font-mono-num text-stone-200 shrink-0">
              {viewerHand.length} {viewerHand.length === 1 ? 'carta' : 'carte'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && activePlayers.some((p) => p.isBot) && (
              <div
                className="flex items-center gap-0.5 bg-stone-950/75 border border-stone-800 rounded-lg p-0.5 text-[10px] sm:text-[11px]"
                title="Velocità turni CPU"
              >
                <span className="px-1 text-stone-400 font-medium hidden sm:inline">CPU</span>
                {(
                  [
                    { id: 'NORMAL', label: '1x' },
                    { id: 'FAST', label: '2x' },
                    { id: 'TURBO', label: '3x' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBotSpeed(opt.id)}
                    className={`px-1.5 py-0.5 rounded font-mono-num font-bold transition-colors cursor-pointer ${
                      botSpeed === opt.id
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            <div className="font-mono-num font-bold text-[11px] sm:text-xs truncate">
              {game.winnerPlayerId
                ? `Vince ${winnerPlayer?.name}`
                : isMyTurn
                ? 'TUO TURNO'
                : `${currentPlayer.name}${currentPlayer.isBot ? ' (CPU)' : ''}`}
            </div>
          </div>
        </div>
      )}

      {/* Instant Objective Victory Claim Banner (always visible even if private desk is closed) */}
      {viewerObjective.fulfilled && !game.winnerPlayerId && viewerPlayer && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-950/85 border-2 border-emerald-400 text-emerald-50 shadow-lg">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-amber-300">Obiettivo Segreto Completato!</span>{' '}
              <span>({viewerObjective.progressText})</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleClaimObjectiveVictory()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg brass-plaque text-xs font-bold cursor-pointer shrink-0"
          >
            <Trophy className="w-4 h-4" />
            <span>Rivela Obiettivo e Vinci!</span>
          </button>
        </div>
      )}

      {/* Main Tactical Layout:
          On mobile/tablet (<xl): 2-column grid where Section A spans 2 cols and the 4 tactical drawers form a 2x2 App Dock!
          On desktop (xl): 12-column War Room (8 cols Map+Roster | 4 cols Dice+Desk+Log) */}
      <div className="grid grid-cols-2 xl:grid-cols-12 gap-2 sm:gap-3.5 xl:gap-5 items-start">
        {/* SECTION A: Turn Action Bar + Illustrated 42-Territory Map */}
        <div className="col-span-2 xl:col-span-8 xl:col-start-1 xl:row-start-1 rounded-xl wood-walnut-frame p-2 sm:p-3.5 space-y-2 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3.5 py-2 rounded-lg bg-[#14100d] border border-stone-800">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded text-[11px] sm:text-xs font-bold whitespace-nowrap ${
                  ARMY_COLOR_TOKENS[currentPlayer.color].badge
                }`}
              >
                {currentPlayer.name}
                {currentPlayer.isBot ? ' (CPU)' : ''}
              </span>
              <span className="text-[11px] sm:text-xs text-stone-200 leading-snug">
                {game.winnerPlayerId
                  ? `Partita conclusa — Vince ${winnerPlayer?.name}!`
                  : !isMyTurn
                  ? `Mosse di ${currentPlayer.name} in corso...`
                  : game.setupStage === 'PIAZZAMENTO'
                  ? `Piazza ${game.placementLeftThisTurn} armate (riserva: ${
                      game.initialArmiesLeft[currentPlayer.id] ?? 0
                    })`
                  : game.pendingConquest
                  ? `Conquista! Scegli quante armate avanzare.`
                  : game.phase === 'RINFORZO'
                  ? `Rinforzo: +${game.reinforcementsLeft} armate da piazzare${
                      mustTradeTris ? ' (Tris obbligatorio!)' : ''
                    }`
                  : game.phase === 'ATTACCO'
                  ? `Attacco: tocca un tuo territorio (2+) e un nemico confinante`
                  : hasAnyValidManeuver
                  ? `Spostamento (1 solo): tocca origine e destinazione alleata`
                  : `Nessuno spostamento utile — premi Fine Turno`}
              </span>
            </div>

            {/* Phase-Specific Quick Controls */}
            {isMyTurn && !game.winnerPlayerId && (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {/* Stepper +1 / +3 / +5 / Tutti durante Piazzamento o Rinforzo */}
                {(game.setupStage === 'PIAZZAMENTO' ||
                  (game.phase === 'RINFORZO' && game.reinforcementsLeft > 0)) && (
                  <div className="flex items-center gap-0.5 sm:gap-1 bg-stone-900 border border-stone-800 rounded-lg p-0.5 text-[11px]">
                    {[
                      { val: 1, label: '+1' },
                      { val: 3, label: '+3' },
                      { val: 5, label: '+5' },
                      { val: 99, label: 'Tutti' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setDeployStep(opt.val)}
                        className={`px-2 py-1 rounded font-mono-num font-bold cursor-pointer ${
                          deployStep === opt.val
                            ? 'bg-amber-500 text-stone-950'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Quick Tris Ready Badge during RINFORZO */}
                {canTradeTrisNow && viewerBestTris && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCardIds(viewerBestTris.cardIds);
                      setDeskRevealed(true);
                      setMobileDeskPopupOpen(true);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/70 hover:bg-amber-500/30 text-amber-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>Tris (+{viewerBestTris.evaluation.totalBonus})</span>
                  </button>
                )}

                {game.setupStage === 'PIAZZAMENTO' && isHost && (
                  <button
                    type="button"
                    onClick={() => void handleAutoFinishSetup()}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Completa </span>
                    <span>Auto</span>
                  </button>
                )}

                {game.setupStage === 'GIOCO' &&
                  game.phase === 'RINFORZO' &&
                  game.reinforcementsLeft === 0 &&
                  !mustTradeTris && (
                    <button
                      type="button"
                      onClick={() => void commitGameState({ ...game, phase: 'ATTACCO' })}
                      className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Attacca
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
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Sposta</span>
                  </button>
                )}

                {game.setupStage === 'GIOCO' &&
                  (game.phase === 'ATTACCO' || game.phase === 'MANOVRA') &&
                  !game.pendingConquest && (
                    <button
                      type="button"
                      disabled={isRollingDice}
                      onClick={() => void finishCurrentTurn()}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg brass-plaque text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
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
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-lg bg-emerald-950/45 border border-emerald-600/50 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-emerald-100">
                  <span>
                    <strong className="text-amber-300">{selectedSourceDef.shortName}</strong> →{' '}
                    <strong className="text-emerald-300">{selectedTargetDef.shortName}</strong>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setManeuverAmount(1)}
                      className="px-1.5 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num text-[10px] font-bold text-stone-300 cursor-pointer"
                    >
                      Min
                    </button>
                    <button
                      type="button"
                      onClick={() => setManeuverAmount((prev) => Math.max(1, prev - 1))}
                      className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                    >
                      -1
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, selectedSourceArmies - 1)}
                      value={maneuverAmount}
                      onChange={(e) => setManeuverAmount(Number(e.target.value))}
                      className="w-16 sm:w-28 accent-emerald-400 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setManeuverAmount((prev) =>
                          Math.min(Math.max(1, selectedSourceArmies - 1), prev + 1)
                        )
                      }
                      className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => setManeuverAmount(Math.max(1, selectedSourceArmies - 1))}
                      className="px-1.5 h-7 rounded bg-stone-900 border border-emerald-500/60 font-mono-num text-[10px] font-bold text-emerald-300 cursor-pointer"
                    >
                      Max
                    </button>
                  </div>
                  <span className="font-mono-num font-bold text-amber-300">
                    {maneuverAmount} arm.
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSourceId(null);
                      setSelectedTargetId(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmStrategicManeuver()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Sposta e Chiudi</span>
                  </button>
                </div>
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
            actionOverlaySlot={
              <div className="space-y-2">
                {/* Compact Turn & Phase Bar inside Fullscreen Map */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#14100d] border border-stone-800 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        ARMY_COLOR_TOKENS[currentPlayer.color].badge
                      }`}
                    >
                      {currentPlayer.name}
                    </span>
                    <span className="text-stone-200 text-[11px] sm:text-xs">
                      {game.setupStage === 'PIAZZAMENTO'
                        ? `Schiera ${game.placementLeftThisTurn} armate`
                        : game.pendingConquest
                        ? `Avanzata in ${TERRITORY_MAP[game.pendingConquest.toId]?.shortName}`
                        : game.phase === 'RINFORZO'
                        ? `Rinforzo: ${game.reinforcementsLeft} armate${mustTradeTris ? ' (Tris obblig.!)' : ''}`
                        : game.phase === 'ATTACCO'
                        ? selectedSourceDef && selectedTargetDef
                          ? `${selectedSourceDef.shortName} (${selectedSourceArmies}) → ${selectedTargetDef.shortName} (${selectedTargetArmies})`
                          : 'Attacco: tocca un tuo territorio (2+) e un nemico'
                        : 'Manovra: tocca origine e destinazione alleata'}
                    </span>
                  </div>

                  {isMyTurn && !game.winnerPlayerId && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(game.setupStage === 'PIAZZAMENTO' ||
                        (game.phase === 'RINFORZO' && game.reinforcementsLeft > 0)) && (
                        <div className="flex items-center gap-0.5 bg-stone-900 border border-stone-800 rounded p-0.5 text-[10px]">
                          {[
                            { val: 1, label: '+1' },
                            { val: 3, label: '+3' },
                            { val: 5, label: '+5' },
                            { val: 99, label: 'Max' },
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => setDeployStep(opt.val)}
                              className={`px-1.5 py-0.5 rounded font-mono-num font-bold cursor-pointer ${
                                deployStep === opt.val ? 'bg-amber-500 text-stone-950' : 'text-stone-400'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {game.setupStage === 'GIOCO' &&
                        game.phase === 'RINFORZO' &&
                        game.reinforcementsLeft === 0 &&
                        !mustTradeTris && (
                          <button
                            type="button"
                            onClick={() => void commitGameState({ ...game, phase: 'ATTACCO' })}
                            className="px-2.5 py-1 rounded bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Attacca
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
                          className="px-2.5 py-1 rounded bg-stone-800 text-stone-200 text-[11px] font-medium cursor-pointer"
                        >
                          Sposta
                        </button>
                      )}

                      {game.setupStage === 'GIOCO' &&
                        (game.phase === 'ATTACCO' || game.phase === 'MANOVRA') &&
                        !game.pendingConquest && (
                          <button
                            type="button"
                            disabled={isRollingDice}
                            onClick={() => void finishCurrentTurn()}
                            className="px-2.5 py-1 rounded brass-plaque text-[11px] font-bold cursor-pointer"
                          >
                            Fine Turno
                          </button>
                        )}
                    </div>
                  )}
                </div>

                {/* Fullscreen Inline Attack Launcher */}
                {isMyTurn &&
                  game.setupStage === 'GIOCO' &&
                  game.phase === 'ATTACCO' &&
                  !game.pendingConquest &&
                  selectedSourceDef &&
                  selectedTargetDef && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/60 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-stone-300">Dadi:</span>
                        {[1, 2, 3].map((d) => {
                          const maxAtk = Math.max(1, Math.min(3, selectedSourceArmies - 1));
                          const disabled = d > maxAtk || isRollingDice;
                          return (
                            <button
                              key={d}
                              type="button"
                              disabled={disabled}
                              onClick={() => setChosenAttackDice(d)}
                              className={`px-2 py-1 rounded font-mono-num text-[11px] font-bold cursor-pointer disabled:opacity-30 ${
                                chosenAttackDice === d
                                  ? 'bg-red-600 text-white'
                                  : 'bg-stone-900 text-stone-300'
                              }`}
                            >
                              {d}d
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSourceId(null);
                            setSelectedTargetId(null);
                          }}
                          className="px-2 py-1 rounded bg-stone-800 text-stone-300 text-[11px] cursor-pointer"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          disabled={isRollingDice}
                          onClick={handleRollAttack}
                          className="px-3 py-1 rounded bg-gradient-to-r from-red-700 to-amber-600 text-white font-bold text-[11px] cursor-pointer"
                        >
                          {isRollingDice ? 'Lancio...' : `Lancia vs ${selectedTargetDef.shortName}`}
                        </button>
                        {selectedSourceArmies >= 4 && selectedTargetArmies >= 2 && (
                          <button
                            type="button"
                            disabled={isRollingDice}
                            onClick={() => void handleBlitzAttack()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 text-stone-950 font-bold text-[11px] cursor-pointer"
                          >
                            <Zap className="w-3 h-3" />
                            <span>Blitz</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                {/* Fullscreen Inline Post-Conquest Advance Bar */}
                {isMyTurn && game.pendingConquest && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-950/75 border border-amber-500/70 text-xs">
                    <span className="text-amber-200 font-semibold text-[11px]">
                      Avanza in {TERRITORY_MAP[game.pendingConquest.toId]?.shortName}:
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setFullscreenConquestCount(game.pendingConquest!.minArmies)}
                        className="px-1.5 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num text-[10px] font-bold text-stone-300 cursor-pointer"
                      >
                        Min
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFullscreenConquestCount((c) =>
                            Math.max(game.pendingConquest!.minArmies, c - 1)
                          )
                        }
                        className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                      >
                        -1
                      </button>
                      <span className="font-mono-num font-bold text-amber-300 px-1">
                        {fullscreenConquestCount} arm.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFullscreenConquestCount((c) =>
                            Math.min(game.pendingConquest!.maxArmies, c + 1)
                          )
                        }
                        className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => setFullscreenConquestCount(game.pendingConquest!.maxArmies)}
                        className="px-1.5 h-7 rounded bg-stone-900 border border-amber-500/60 font-mono-num text-[10px] font-bold text-amber-300 cursor-pointer"
                      >
                        Max
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConfirmConquestMove(fullscreenConquestCount)}
                        className="px-3 py-1 rounded brass-plaque text-[11px] font-bold cursor-pointer ml-0.5"
                      >
                        Conferma
                      </button>
                    </div>
                  </div>
                )}

                {/* Fullscreen Inline Maneuver Bar */}
                {isMyTurn &&
                  game.setupStage === 'GIOCO' &&
                  game.phase === 'MANOVRA' &&
                  selectedSourceDef &&
                  selectedTargetDef && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-950/75 border border-emerald-500/70 text-xs">
                      <span className="text-emerald-200 text-[11px]">
                        {selectedSourceDef.shortName} → {selectedTargetDef.shortName}:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setManeuverAmount(1)}
                          className="px-1.5 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num text-[10px] font-bold text-stone-300 cursor-pointer"
                        >
                          Min
                        </button>
                        <button
                          type="button"
                          onClick={() => setManeuverAmount((prev) => Math.max(1, prev - 1))}
                          className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                        >
                          -1
                        </button>
                        <span className="font-mono-num font-bold text-amber-300 px-1">
                          {maneuverAmount} arm.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setManeuverAmount((prev) =>
                              Math.min(Math.max(1, selectedSourceArmies - 1), prev + 1)
                            )
                          }
                          className="w-7 h-7 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => setManeuverAmount(Math.max(1, selectedSourceArmies - 1))}
                          className="px-1.5 h-7 rounded bg-stone-900 border border-emerald-500/60 font-mono-num text-[10px] font-bold text-emerald-300 cursor-pointer"
                        >
                          Max
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmStrategicManeuver()}
                          className="px-3 py-1 rounded bg-emerald-600 text-white font-bold text-[11px] cursor-pointer ml-0.5"
                        >
                          Sposta e Chiudi
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            }
          />

          {/* Mobile Quick Tactical Strip right under the Map (xl:hidden) */}
          <div className="xl:hidden space-y-2">
            {/* Mandatory 5+ cards Tris alert button on mobile */}
            {isMyTurn && mustTradeTris && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-950/75 border border-amber-500/80 text-xs">
                <span className="text-amber-200 font-semibold">
                  Hai {viewerHand.length} carte: scambia subito un Tris!
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDeskRevealed(true);
                    setMobileDeskPopupOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg brass-plaque font-bold text-xs cursor-pointer shrink-0"
                >
                  Apri Carte &amp; Tris
                </button>
              </div>
            )}

            {/* Mobile Inline Attack Launcher when Source + Target are selected */}
            {isMyTurn &&
              game.setupStage === 'GIOCO' &&
              game.phase === 'ATTACCO' &&
              !game.pendingConquest &&
              selectedSourceDef &&
              selectedTargetDef && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-500/60 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-stone-100">
                      {selectedSourceDef.shortName} ({selectedSourceArmies}) →{' '}
                      <span className="text-red-300">
                        {selectedTargetDef.shortName} ({selectedTargetArmies})
                      </span>
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((d) => {
                        const maxAtk = Math.max(1, Math.min(3, selectedSourceArmies - 1));
                        const disabled = d > maxAtk || isRollingDice;
                        return (
                          <button
                            key={d}
                            type="button"
                            disabled={disabled}
                            onClick={() => setChosenAttackDice(d)}
                            className={`px-2 py-1 rounded font-mono-num text-[11px] font-bold cursor-pointer disabled:opacity-30 ${
                              chosenAttackDice === d
                                ? 'bg-red-600 text-white'
                                : 'bg-stone-900 text-stone-300'
                            }`}
                          >
                            {d}d
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSourceId(null);
                        setSelectedTargetId(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-stone-800 text-stone-300 text-xs cursor-pointer"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      disabled={isRollingDice}
                      onClick={handleRollAttack}
                      className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-red-700 to-amber-600 text-white font-bold text-xs cursor-pointer"
                    >
                      {isRollingDice ? 'Lancio...' : 'Lancia Dadi'}
                    </button>
                    {selectedSourceArmies >= 4 && selectedTargetArmies >= 2 && (
                      <button
                        type="button"
                        disabled={isRollingDice}
                        onClick={() => void handleBlitzAttack()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-stone-950 font-bold text-xs cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Blitz</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

            {/* Mobile Inline Post-Conquest Advance Bar */}
            {isMyTurn && game.pendingConquest && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-950/75 border border-amber-500/70 text-xs">
                <span className="text-amber-200 font-semibold">
                  Avanza in {TERRITORY_MAP[game.pendingConquest.toId]?.shortName}:
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFullscreenConquestCount(game.pendingConquest!.minArmies)}
                    className="px-2 h-8 rounded bg-stone-900 border border-stone-700 font-mono-num text-[11px] font-bold text-stone-300 cursor-pointer"
                  >
                    Min
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFullscreenConquestCount((c) =>
                        Math.max(game.pendingConquest!.minArmies, c - 1)
                      )
                    }
                    className="w-8 h-8 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                  >
                    -1
                  </button>
                  <span className="font-mono-num font-bold text-amber-300 px-1">
                    {fullscreenConquestCount} arm.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFullscreenConquestCount((c) =>
                        Math.min(game.pendingConquest!.maxArmies, c + 1)
                      )
                    }
                    className="w-8 h-8 rounded bg-stone-900 border border-stone-700 font-mono-num font-bold text-stone-200 cursor-pointer"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullscreenConquestCount(game.pendingConquest!.maxArmies)}
                    className="px-2 h-8 rounded bg-stone-900 border border-amber-500/60 font-mono-num text-[11px] font-bold text-amber-300 cursor-pointer"
                  >
                    Max
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmConquestMove(fullscreenConquestCount)}
                    className="px-3.5 py-1.5 rounded-lg brass-plaque text-xs font-bold cursor-pointer ml-0.5"
                  >
                    Conferma
                  </button>
                </div>
              </div>
            )}

            {/* Last Combat Mini-Banner on Mobile */}
            {game.lastCombat && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#14100d] border border-stone-800 text-[11px] text-stone-300">
                <div className="truncate">
                  <span className="text-amber-300 font-semibold">
                    {game.lastCombat.fromTerritoryName} → {game.lastCombat.toTerritoryName}:
                  </span>{' '}
                  <span className="font-mono-num">
                    [{game.lastCombat.attackDice.join(',')}] vs [{game.lastCombat.defenseDice.join(',')}]
                  </span>{' '}
                  <span>
                    ({game.lastCombat.conquered
                      ? 'CONQUISTATO!'
                      : `-${game.lastCombat.attackerLosses} Att, -${game.lastCombat.defenderLosses} Dif`})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDicePopupOpen(true)}
                  className="text-amber-300 font-semibold underline shrink-0 cursor-pointer"
                >
                  Dadi 3D
                </button>
              </div>
            )}
          </div>
        </div>

        {/* SECTION B (Right col on xl; participates in 2x2 Thumb-Zone App Dock on mobile/tablet via contents xl:block!): Dice Tray + Private Desk + Log */}
        <div className="contents xl:block xl:col-span-4 xl:col-start-9 xl:row-start-1 xl:row-span-2 xl:space-y-4">
          {/* 1. Vassoio Lancio Dadi 3 vs 3 (Compact Dock Tile on mobile, inline on xl) */}
          <MobileCollapsible
            title="Vassoio Dadi"
            summary={
              game.pendingConquest
                ? `Avanza in ${TERRITORY_MAP[game.pendingConquest.toId]?.shortName}`
                : selectedSourceDef && selectedTargetDef
                ? `${selectedSourceDef.shortName} vs ${selectedTargetDef.shortName}`
                : game.lastCombat
                ? `[${game.lastCombat.attackDice.join('-')}] vs [${game.lastCombat.defenseDice.join('-')}]`
                : '3 Rossi vs 3 Blu'
            }
            icon={<Dices className="w-4 h-4 text-red-400" />}
            triggerLabel="Dadi"
            compactMobileTrigger
            open={mobileDicePopupOpen}
            onOpenChange={setMobileDicePopupOpen}
            alwaysOpenOn="xl"
            bareDesktop
            className="rounded-xl bg-[#161c18] border border-stone-800"
          >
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
              onBlitzAttack={() => void handleBlitzAttack()}
              onCancelSelection={() => {
                setSelectedSourceId(null);
                setSelectedTargetId(null);
              }}
              lastCombat={game.lastCombat}
              combatSeq={game.combatSeq}
              pendingConquest={pendingConquestInfo}
              isMyTurn={isMyTurn}
              onConfirmConquestMove={(qty) => void handleConfirmConquestMove(qty)}
            />
          </MobileCollapsible>

          {/* 2. Mano Privata Carte Territorio & Carta Obiettivo Segreto (Compact Dock Tile on mobile, inline on xl) */}
          <MobileCollapsible
            title={`Carte & Obiettivo`}
            summary={
              viewerObjective.fulfilled
                ? 'Obiettivo Completato!'
                : mustTradeTris
                ? 'Tris Obbligatorio!'
                : `${viewerHand.length} carte · ${viewerObjective.progressText || 'Segreto'}`
            }
            icon={<Layers className="w-4 h-4 text-amber-400" />}
            triggerLabel={mustTradeTris ? 'Tris!' : `${viewerHand.length}`}
            compactMobileTrigger
            open={mobileDeskPopupOpen}
            onOpenChange={setMobileDeskPopupOpen}
            alwaysOpenOn="xl"
            bareDesktop
            className={`rounded-xl bg-[#161c18] border ${
              viewerObjective.fulfilled
                ? 'border-emerald-400 ring-1 ring-emerald-400/60'
                : mustTradeTris
                ? 'border-amber-400 ring-1 ring-amber-400/60'
                : 'border-stone-800'
            }`}
          >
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
          </MobileCollapsible>

          {/* 3. Diario di Campagna (Compact Dock Tile on mobile, always open on xl) */}
          <MobileCollapsible
            title="Cronaca"
            summary={game.battleLog[0] || 'Eventi partita'}
            icon={<ScrollText className="w-4 h-4 text-amber-400" />}
            triggerLabel="Log"
            compactMobileTrigger
            defaultOpen={false}
            alwaysOpenOn="xl"
            className="rounded-xl bg-[#161c18] border border-stone-800"
            bodyClassName="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2 border-t border-stone-800"
          >
            <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-1 text-xs text-stone-300">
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
          </MobileCollapsible>
        </div>

        {/* SECTION C: Commanders Table Roster (4th tile of the 2x2 Dock on mobile, always open on xl) */}
        <MobileCollapsible
          title={`Comandanti (${activePlayers.length})`}
          summary={
            currentBreakdown && game.setupStage === 'GIOCO'
              ? `${currentPlayer.name} (+${currentBreakdown.territoryBonus})`
              : `${currentPlayer.name}`
          }
          icon={<Users className="w-4 h-4 text-amber-400" />}
          triggerLabel="Stato"
          compactMobileTrigger
          rightSlot={
            currentBreakdown && game.setupStage === 'GIOCO' ? (
              <span className="hidden xl:inline text-xs text-stone-400 font-mono-num">
                Rinforzo {currentPlayer.name}: +{currentBreakdown.territoryBonus} terr.
                {currentBreakdown.continentBonuses.length > 0 &&
                  ` + ${currentBreakdown.continentBonuses
                    .map((b) => `${b.continent.name} +${b.bonus}`)
                    .join(', ')}`}
              </span>
            ) : undefined
          }
          defaultOpen={false}
          alwaysOpenOn="xl"
          className="xl:col-span-8 xl:col-start-1 xl:row-start-2 rounded-xl bg-[#161c18] border border-stone-800"
          bodyClassName="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2.5 border-t border-stone-800"
        >
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5">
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
                  className={`rounded-lg p-2.5 sm:p-3 border transition-colors ${
                    isTurn
                      ? 'bg-amber-950/25 border-amber-500/60'
                      : isEliminated
                      ? 'bg-[#111512] border-stone-800/60 opacity-50'
                      : 'bg-[#121714] border-stone-800/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full shrink-0 ${token.dot}`} />
                      <span className="text-xs sm:text-sm font-semibold text-stone-100 truncate">
                        {p.name}
                        {p.id === myPhonePlayerId ? ' (Tu)' : ''}
                      </span>
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-mono-num text-stone-400 shrink-0">
                      {isEliminated
                        ? 'Elim.'
                        : isTurn
                        ? 'Turno'
                        : game.setupStage === 'PIAZZAMENTO'
                        ? `Ris. ${game.initialArmiesLeft[p.id] ?? 0}`
                        : ''}
                    </span>
                  </div>

                  <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 text-[11px] sm:text-xs text-stone-300 font-mono-num">
                    <span>{owned.length} terr.</span>
                    <span className="text-stone-600" aria-hidden="true">·</span>
                    <span>{totalArmies} arm.</span>
                    <span className="text-stone-600" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-amber-300/90">
                      <Layers className="w-3 h-3" />
                      {cardsCount}
                    </span>
                  </div>

                  {conts.length > 0 && (
                    <div className="mt-1 text-[10px] sm:text-[11px] text-emerald-300 truncate">
                      {conts.map((c) => `${CONTINENTS[c].name} +${CONTINENTS[c].bonus}`).join(', ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </MobileCollapsible>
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
