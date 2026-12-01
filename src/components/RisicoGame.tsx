import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Shield,
  Swords,
  Eye,
  EyeOff,
  RotateCcw,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
  Dices,
  ArrowRightLeft,
  PlusCircle,
  Wifi,
} from 'lucide-react';
import { TablePlayer, PlayerColor } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc, OnlineSecretDoc } from '../services/roomService';
import {
  computeDeterministicRisicoReinforcement,
  computeDeterministicRisicoAttack,
  computeDeterministicRisicoManeuver,
} from '../utils/deterministicEngine';

interface RisicoGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  mySecret?: OnlineSecretDoc | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
  onDealSecret?: (targetUid: string, payload: Record<string, unknown>) => Promise<void>;
}

type TurnPhase = 'RINFORZO' | 'ATTACCO' | 'MANOVRA';
type ContinentId = 'ATLANTICO' | 'EUROPA' | 'SUD' | 'ORIENTE';

interface TerritoryDef {
  id: string;
  name: string;
  continent: ContinentId;
  x: number;
  y: number;
  neighbors: string[];
}

interface TerritoryState {
  ownerId: string;
  armies: number;
}

interface DiceCombatResult {
  attackerName: string;
  defenderName: string;
  fromTerritory: string;
  toTerritory: string;
  attackDice: number[];
  defenseDice: number[];
  attackerLosses: number;
  defenderLosses: number;
  conquered: boolean;
}

interface SecretObjective {
  id: string;
  title: string;
  description: string;
  checkVictory: (playerId: string, territories: Record<string, TerritoryState>) => boolean;
}

const CONTINENTS: Record<ContinentId, { name: string; bonus: number; stroke: string }> = {
  ATLANTICO: { name: 'Alleanza Atlantica', bonus: 3, stroke: '#d97706' },
  EUROPA: { name: 'Vecchio Continente', bonus: 4, stroke: '#60a5fa' },
  SUD: { name: 'Bacino del Sud', bonus: 3, stroke: '#34d399' },
  ORIENTE: { name: "Impero d'Oriente", bonus: 4, stroke: '#c084fc' },
};

const TERRITORIES: TerritoryDef[] = [
  { id: 'alaska', name: 'Alaska', continent: 'ATLANTICO', x: 110, y: 110, neighbors: ['canada', 'urali'] },
  { id: 'canada', name: 'Canada', continent: 'ATLANTICO', x: 225, y: 115, neighbors: ['alaska', 'usa', 'britannia'] },
  { id: 'usa', name: 'Stati Uniti', continent: 'ATLANTICO', x: 195, y: 210, neighbors: ['canada', 'messico'] },
  { id: 'messico', name: 'Messico', continent: 'ATLANTICO', x: 185, y: 305, neighbors: ['usa', 'brasile', 'ande'] },

  { id: 'ande', name: 'Ande', continent: 'SUD', x: 215, y: 415, neighbors: ['messico', 'brasile'] },
  { id: 'brasile', name: 'Brasile', continent: 'SUD', x: 310, y: 395, neighbors: ['messico', 'ande', 'maghreb'] },
  { id: 'maghreb', name: 'Maghreb', continent: 'SUD', x: 465, y: 335, neighbors: ['brasile', 'gallia', 'italia', 'egitto'] },
  { id: 'egitto', name: 'Egitto', continent: 'SUD', x: 575, y: 345, neighbors: ['maghreb', 'italia', 'persia'] },

  { id: 'britannia', name: 'Britannia', continent: 'EUROPA', x: 425, y: 130, neighbors: ['canada', 'gallia', 'germania'] },
  { id: 'gallia', name: 'Gallia', continent: 'EUROPA', x: 445, y: 225, neighbors: ['britannia', 'germania', 'italia', 'maghreb'] },
  { id: 'germania', name: 'Germania', continent: 'EUROPA', x: 545, y: 150, neighbors: ['britannia', 'gallia', 'italia', 'urali'] },
  { id: 'italia', name: 'Penisola Italica', continent: 'EUROPA', x: 545, y: 245, neighbors: ['gallia', 'germania', 'maghreb', 'egitto', 'persia'] },

  { id: 'urali', name: 'Steppe degli Urali', continent: 'ORIENTE', x: 700, y: 125, neighbors: ['alaska', 'germania', 'persia', 'cina'] },
  { id: 'persia', name: 'Persia', continent: 'ORIENTE', x: 695, y: 265, neighbors: ['italia', 'egitto', 'urali', 'cina', 'australia'] },
  { id: 'cina', name: 'Impero Cinese', continent: 'ORIENTE', x: 830, y: 195, neighbors: ['urali', 'persia', 'australia'] },
  { id: 'australia', name: 'Arcipelago Australe', continent: 'ORIENTE', x: 835, y: 385, neighbors: ['persia', 'cina'] },
];

const COLOR_STYLES: Record<PlayerColor, { fill: string; border: string; badge: string; tankLight: string }> = {
  red: { fill: '#7f1d1d', border: '#f87171', badge: 'bg-red-700 text-red-50', tankLight: '#fca5a5' },
  blue: { fill: '#1e3a8a', border: '#60a5fa', badge: 'bg-blue-700 text-blue-50', tankLight: '#93c5fd' },
  amber: { fill: '#92400e', border: '#fbbf24', badge: 'bg-amber-600 text-stone-950', tankLight: '#fde68a' },
  emerald: { fill: '#064e3b', border: '#34d399', badge: 'bg-emerald-700 text-emerald-50', tankLight: '#6ee7b7' },
  purple: { fill: '#4c1d95', border: '#c084fc', badge: 'bg-purple-700 text-purple-50', tankLight: '#d8b4fe' },
  cyan: { fill: '#164e63', border: '#22d3ee', badge: 'bg-cyan-700 text-cyan-50', tankLight: '#67e8f9' },
};

// Dado Fisico 3D con puntini (1-6) e animazione di rotolamento
const PhysicalDie3D: React.FC<{ value: number; side: 'ATTACK' | 'DEFENSE'; rollKey: number }> = ({
  value,
  side,
  rollKey,
}) => {
  const pipsByValue: Record<number, [number, number][]> = {
    1: [[16, 16]],
    2: [[9, 9], [23, 23]],
    3: [[9, 9], [16, 16], [23, 23]],
    4: [[9, 9], [23, 9], [9, 23], [23, 23]],
    5: [[9, 9], [23, 9], [16, 16], [9, 23], [23, 23]],
    6: [[9, 8], [23, 8], [9, 16], [23, 16], [9, 24], [23, 24]],
  };
  const pips = pipsByValue[value] || pipsByValue[1];
  const isAtk = side === 'ATTACK';

  return (
    <svg
      key={rollKey}
      viewBox="0 0 32 32"
      className="w-10 h-10 shrink-0 animate-dice-tumble drop-shadow-[0_4px_6px_rgba(0,0,0,0.65)]"
      aria-label={`Dado ${side === 'ATTACK' ? 'Rosso' : 'Blu'} valore ${value}`}
    >
      <defs>
        <linearGradient id={isAtk ? 'dieRedGrad' : 'dieBlueGrad'} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isAtk ? '#ef4444' : '#3b82f6'} />
          <stop offset="65%" stopColor={isAtk ? '#b91c1c' : '#1d4ed8'} />
          <stop offset="100%" stopColor={isAtk ? '#7f1d1d' : '#1e3a8a'} />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="6"
        fill={`url(#${isAtk ? 'dieRedGrad' : 'dieBlueGrad'})`}
        stroke={isAtk ? '#fca5a5' : '#93c5fd'}
        strokeWidth="1.5"
      />
      {/* Riflesso smussato superiore */}
      <path d="M5 5 L27 5" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" strokeLinecap="round" />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r="2.4"
          fill={isAtk ? '#fef2f2' : '#eff6ff'}
          stroke="rgba(0,0,0,0.35)"
          strokeWidth="0.5"
        />
      ))}
    </svg>
  );
};

const OBJECTIVES_POOL: SecretObjective[] = [
  {
    id: 'obj-10',
    title: 'Supremazia Strategica',
    description: 'Conquista e presidia almeno 10 territori sulla mappa globale.',
    checkVictory: (pid, terr) => Object.values(terr).filter((t) => t.ownerId === pid).length >= 10,
  },
  {
    id: 'obj-eu',
    title: 'Egemonia Europea',
    description: 'Controlla il Vecchio Continente e almeno 8 territori complessivi.',
    checkVictory: (pid, terr) => {
      const euOwned = TERRITORIES.filter((t) => t.continent === 'EUROPA').every((t) => terr[t.id]?.ownerId === pid);
      const total = Object.values(terr).filter((t) => t.ownerId === pid).length;
      return euOwned && total >= 8;
    },
  },
  {
    id: 'obj-east',
    title: 'Via della Seta',
    description: "Controlla l'Impero d'Oriente e almeno 8 territori complessivi.",
    checkVictory: (pid, terr) => {
      const eastOwned = TERRITORIES.filter((t) => t.continent === 'ORIENTE').every((t) => terr[t.id]?.ownerId === pid);
      const total = Object.values(terr).filter((t) => t.ownerId === pid).length;
      return eastOwned && total >= 8;
    },
  },
  {
    id: 'obj-south',
    title: 'Rotta Australe',
    description: 'Controlla il Bacino del Sud e almeno 8 territori complessivi.',
    checkVictory: (pid, terr) => {
      const southOwned = TERRITORIES.filter((t) => t.continent === 'SUD').every((t) => terr[t.id]?.ownerId === pid);
      const total = Object.values(terr).filter((t) => t.ownerId === pid).length;
      return southOwned && total >= 8;
    },
  },
];

function calculateReinforcements(playerId: string, territories: Record<string, TerritoryState>): number {
  const ownedIds = Object.keys(territories).filter((id) => territories[id].ownerId === playerId);
  let total = Math.max(3, Math.floor(ownedIds.length / 3));

  (Object.keys(CONTINENTS) as ContinentId[]).forEach((cId) => {
    const inCont = TERRITORIES.filter((t) => t.continent === cId);
    if (inCont.every((t) => territories[t.id]?.ownerId === playerId)) {
      total += CONTINENTS[cId].bonus;
    }
  });
  return total;
}

export const RisicoGame: React.FC<RisicoGameProps> = ({
  players,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  mySecret,
  onPushGameState,
  onDealSecret,
}) => {
  const isOnline = Boolean(onlineRoom && onPushGameState);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;
  const activePlayers = useMemo(() => players.slice(0, 6), [players]);

  const [territories, setTerritories] = useState<Record<string, TerritoryState>>({});
  const [objectivesByPlayer, setObjectivesByPlayer] = useState<Record<string, string>>({});
  const [currentTurnIdx, setCurrentTurnIdx] = useState<number>(0);
  const [phase, setPhase] = useState<TurnPhase>('RINFORZO');
  const [reinforcementsLeft, setReinforcementsLeft] = useState<number>(3);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [lastCombat, setLastCombat] = useState<DiceCombatResult | null>(null);
  const [diceRollSeq, setDiceRollSeq] = useState<number>(1);
  const [battleLog, setBattleLog] = useState<string[]>([]);
  const [showObjective, setShowObjective] = useState<boolean>(false);
  const [winnerPlayerId, setWinnerPlayerId] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [roundNumber, setRoundNumber] = useState<number>(1);

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const pushOnline = useCallback(
    async (
      nextTerr: Record<string, TerritoryState>,
      nextTurn: number,
      nextPhase: TurnPhase,
      nextReinf: number,
      nextCombat: DiceCombatResult | null,
      nextLog: string[],
      nextRound: number,
      nextWinnerId: string | null,
      nextObjMap: Record<string, string>
    ) => {
      if (!isOnline || !onPushGameState) return;
      await onPushGameState({
        kind: 'RISICO',
        territories: nextTerr,
        currentTurnIdx: nextTurn,
        phase: nextPhase,
        reinforcementsLeft: nextReinf,
        lastCombat: nextCombat,
        battleLog: nextLog.slice(0, 15),
        roundNumber: nextRound,
        winnerPlayerId: nextWinnerId,
        objectivesByPlayer: nextObjMap,
      });
    },
    [isOnline, onPushGameState]
  );

  // Sync from Firestore
  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as {
      kind?: string;
      territories?: Record<string, TerritoryState>;
      currentTurnIdx?: number;
      phase?: TurnPhase;
      reinforcementsLeft?: number;
      lastCombat?: DiceCombatResult | null;
      battleLog?: string[];
      roundNumber?: number;
      winnerPlayerId?: string | null;
      objectivesByPlayer?: Record<string, string>;
    };
    if (gs.kind !== 'RISICO') return;
    if (gs.territories) setTerritories(gs.territories);
    if (typeof gs.currentTurnIdx === 'number') setCurrentTurnIdx(gs.currentTurnIdx);
    if (gs.phase) setPhase(gs.phase);
    if (typeof gs.reinforcementsLeft === 'number') setReinforcementsLeft(gs.reinforcementsLeft);
    if (gs.lastCombat !== undefined) setLastCombat(gs.lastCombat);
    if (Array.isArray(gs.battleLog)) setBattleLog(gs.battleLog);
    if (typeof gs.roundNumber === 'number') setRoundNumber(gs.roundNumber);
    if (gs.winnerPlayerId !== undefined) setWinnerPlayerId(gs.winnerPlayerId);
    if (gs.objectivesByPlayer) setObjectivesByPlayer(gs.objectivesByPlayer);
  }, [isOnline, onlineRoom?.gameState]);

  const initMatch = useCallback(async () => {
    if (activePlayers.length === 0) return;
    const shuffledTerr = [...TERRITORIES].sort(() => Math.random() - 0.5);
    const nextTerritories: Record<string, TerritoryState> = {};

    shuffledTerr.forEach((t, idx) => {
      const owner = activePlayers[idx % activePlayers.length];
      nextTerritories[t.id] = { ownerId: owner.id, armies: 3 };
    });

    const nextObjIds: Record<string, string> = {};
    activePlayers.forEach((p, idx) => {
      nextObjIds[p.id] = OBJECTIVES_POOL[idx % OBJECTIVES_POOL.length].id;
    });

    const firstPlayer = activePlayers[0];
    const firstReinf = calculateReinforcements(firstPlayer.id, nextTerritories);
    const initLog = [`Partita iniziata! ${firstPlayer.name} riceve ${firstReinf} carri armati di rinforzo.`];

    setTerritories(nextTerritories);
    setObjectivesByPlayer(nextObjIds);
    setCurrentTurnIdx(0);
    setPhase('RINFORZO');
    setReinforcementsLeft(firstReinf);
    setSelectedSourceId(null);
    setSelectedTargetId(null);
    setLastCombat(null);
    setShowObjective(false);
    setWinnerPlayerId(null);
    setRoundNumber(1);
    setBattleLog(initLog);

    if (isOnline && isHost) {
      if (onDealSecret) {
        await Promise.all(
          activePlayers.map((p) => {
            const obj = OBJECTIVES_POOL.find((o) => o.id === nextObjIds[p.id]) || OBJECTIVES_POOL[0];
            return onDealSecret(p.id, {
              objectiveId: obj.id,
              title: obj.title,
              description: obj.description,
            });
          })
        );
      }
      await pushOnline(nextTerritories, 0, 'RINFORZO', firstReinf, null, initLog, 1, null, nextObjIds);
    }
  }, [activePlayers, isOnline, isHost, onDealSecret, pushOnline]);

  useEffect(() => {
    if (isOnline) {
      const gs = onlineRoom?.gameState as { kind?: string } | undefined;
      if (gs?.kind !== 'RISICO' && isHost && activePlayers.length > 0) {
        void initMatch();
      }
    } else {
      void initMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, isHost]);

  const currentPlayer = activePlayers[currentTurnIdx % activePlayers.length] || activePlayers[0];
  const isMyTurn = !isOnline || currentPlayer?.id === currentUid;
  const winnerPlayer = activePlayers.find((p) => p.id === winnerPlayerId) || null;

  const checkVictoryForPlayer = useCallback(
    (player: TablePlayer, updatedTerritories: Record<string, TerritoryState>): boolean => {
      const objId = objectivesByPlayer[player.id];
      const obj = OBJECTIVES_POOL.find((o) => o.id === objId);
      const allOwned = Object.values(updatedTerritories).every((t) => t.ownerId === player.id);
      if (allOwned || (obj && obj.checkVictory(player.id, updatedTerritories))) {
        tabletopSound.playPrizeFanfare();
        setWinnerPlayerId(player.id);
        onRecordWin(player.id);
        return true;
      }
      return false;
    },
    [objectivesByPlayer, onRecordWin]
  );

  const advanceToNextPlayer = useCallback(
    (latestTerritories: Record<string, TerritoryState>) => {
      for (let step = 1; step <= activePlayers.length; step++) {
        const nextIdx = (currentTurnIdx + step) % activePlayers.length;
        const candidate = activePlayers[nextIdx];
        const hasTerritories = Object.values(latestTerritories).some((t) => t.ownerId === candidate.id);
        if (hasTerritories) {
          const reinf = calculateReinforcements(candidate.id, latestTerritories);
          const nextRound = nextIdx <= currentTurnIdx ? roundNumber + 1 : roundNumber;
          const nextLog = [
            `Turno di ${candidate.name}: +${reinf} carri armati di rinforzo disponibili.`,
            ...battleLog.slice(0, 14),
          ];
          setCurrentTurnIdx(nextIdx);
          setPhase('RINFORZO');
          setReinforcementsLeft(reinf);
          setSelectedSourceId(null);
          setSelectedTargetId(null);
          setShowObjective(false);
          setRoundNumber(nextRound);
          setBattleLog(nextLog);
          if (isOnline) {
            void pushOnline(
              latestTerritories,
              nextIdx,
              'RINFORZO',
              reinf,
              lastCombat,
              nextLog,
              nextRound,
              winnerPlayerId,
              objectivesByPlayer
            );
          }
          return;
        }
      }
    },
    [
      activePlayers,
      currentTurnIdx,
      roundNumber,
      battleLog,
      isOnline,
      pushOnline,
      lastCombat,
      winnerPlayerId,
      objectivesByPlayer,
    ]
  );

  const executeDiceAttack = useCallback(
    (sourceId: string, targetId: string, currentTerr: Record<string, TerritoryState>) => {
      const src = currentTerr[sourceId];
      const trg = currentTerr[targetId];
      if (!src || !trg || src.armies < 2) return currentTerr;

      const srcDef = TERRITORIES.find((t) => t.id === sourceId)!;
      const trgDef = TERRITORIES.find((t) => t.id === targetId)!;
      const attacker = activePlayers.find((p) => p.id === src.ownerId)!;
      const defender = activePlayers.find((p) => p.id === trg.ownerId)!;

      const numAtkDice = Math.min(3, src.armies - 1);
      const numDefDice = Math.min(2, trg.armies);

      const attackDice = Array.from({ length: numAtkDice }, () => Math.floor(Math.random() * 6) + 1).sort(
        (a, b) => b - a
      );
      const defenseDice = Array.from({ length: numDefDice }, () => Math.floor(Math.random() * 6) + 1).sort(
        (a, b) => b - a
      );

      tabletopSound.playDiceRoll();
      setDiceRollSeq((prev) => prev + 1);

      let atkLosses = 0;
      let defLosses = 0;
      const comparisons = Math.min(attackDice.length, defenseDice.length);

      for (let i = 0; i < comparisons; i++) {
        if (attackDice[i] > defenseDice[i]) defLosses++;
        else atkLosses++;
      }

      const nextTerr = { ...currentTerr };
      const remainingDefArmies = trg.armies - defLosses;
      const remainingAtkArmies = src.armies - atkLosses;

      let conquered = false;
      if (remainingDefArmies <= 0) {
        conquered = true;
        tabletopSound.playBellChime();
        const movingArmies = Math.min(numAtkDice, remainingAtkArmies - 1);
        nextTerr[sourceId] = { ...src, armies: remainingAtkArmies - movingArmies };
        nextTerr[targetId] = { ownerId: src.ownerId, armies: Math.max(1, movingArmies) };
      } else {
        nextTerr[sourceId] = { ...src, armies: remainingAtkArmies };
        nextTerr[targetId] = { ...trg, armies: remainingDefArmies };
      }

      const combatResult: DiceCombatResult = {
        attackerName: attacker.name,
        defenderName: defender.name,
        fromTerritory: srcDef.name,
        toTerritory: trgDef.name,
        attackDice,
        defenseDice,
        attackerLosses: atkLosses,
        defenderLosses: defLosses,
        conquered,
      };

      const logMsg = conquered
        ? `${attacker.name} ha CONQUISTATO ${trgDef.name} da ${srcDef.name}! (Dadi [${attackDice.join(',')}] vs [${defenseDice.join(',')}])`
        : `Battaglia ${srcDef.name} → ${trgDef.name}: Attacco [${attackDice.join(',')}] vs Difesa [${defenseDice.join(',')}] (-${atkLosses} att, -${defLosses} dif)`;

      const nextLog = [logMsg, ...battleLog.slice(0, 14)];
      setLastCombat(combatResult);
      setTerritories(nextTerr);
      setBattleLog(nextLog);

      const won = checkVictoryForPlayer(attacker, nextTerr);
      if (isOnline) {
        void pushOnline(
          nextTerr,
          currentTurnIdx,
          phase,
          reinforcementsLeft,
          combatResult,
          nextLog,
          roundNumber,
          won ? attacker.id : winnerPlayerId,
          objectivesByPlayer
        );
      }

      return nextTerr;
    },
    [
      activePlayers,
      battleLog,
      checkVictoryForPlayer,
      isOnline,
      pushOnline,
      currentTurnIdx,
      phase,
      reinforcementsLeft,
      roundNumber,
      winnerPlayerId,
      objectivesByPlayer,
    ]
  );

  // Motore Deterministico Automa CPU (100% Matematico Locale, Zero AI)
  useEffect(() => {
    if (isOnline || !currentPlayer || !currentPlayer.isBot || winnerPlayer || Object.keys(territories).length === 0) {
      return;
    }

    const timer = setTimeout(() => {
      if (phase === 'RINFORZO') {
        const decision = computeDeterministicRisicoReinforcement(
          currentPlayer.id,
          territories,
          TERRITORIES
        );
        if (!decision) {
          advanceToNextPlayer(territories);
          return;
        }

        const nextTerr = {
          ...territories,
          [decision.territoryId]: {
            ...territories[decision.territoryId],
            armies: territories[decision.territoryId].armies + reinforcementsLeft,
          },
        };
        const tName = TERRITORIES.find((t) => t.id === decision.territoryId)?.name;
        tabletopSound.playTokenPlace();
        setTerritories(nextTerr);
        setReinforcementsLeft(0);
        setPhase('ATTACCO');
        setBattleLog((prev) => [
          `${currentPlayer.name} [Motore Deterministico Score=${decision.formulaScore}] schiera +${reinforcementsLeft} carri in ${tName}.`,
          ...prev.slice(0, 14),
        ]);
      } else if (phase === 'ATTACCO') {
        const attackDecision = computeDeterministicRisicoAttack(
          currentPlayer.id,
          territories,
          TERRITORIES
        );

        if (attackDecision) {
          executeDiceAttack(attackDecision.sourceId, attackDecision.targetId, territories);
        } else {
          setPhase('MANOVRA');
        }
      } else if (phase === 'MANOVRA') {
        const maneuver = computeDeterministicRisicoManeuver(
          currentPlayer.id,
          territories,
          TERRITORIES
        );
        if (maneuver) {
          const fromSt = territories[maneuver.fromId];
          const toSt = territories[maneuver.toId];
          const fromName = TERRITORIES.find((t) => t.id === maneuver.fromId)?.name;
          const toName = TERRITORIES.find((t) => t.id === maneuver.toId)?.name;
          const movedTerr = {
            ...territories,
            [maneuver.fromId]: { ...fromSt, armies: fromSt.armies - 1 },
            [maneuver.toId]: { ...toSt, armies: toSt.armies + 1 },
          };
          setTerritories(movedTerr);
          setBattleLog((prev) => [
            `${currentPlayer.name} [Manovra Deterministica] sposta 1 carro da ${fromName} al fronte di ${toName}.`,
            ...prev.slice(0, 14),
          ]);
          advanceToNextPlayer(movedTerr);
        } else {
          advanceToNextPlayer(territories);
        }
      }
    }, 700);

    return () => clearTimeout(timer);
  }, [
    isOnline,
    currentPlayer,
    winnerPlayer,
    phase,
    territories,
    reinforcementsLeft,
    advanceToNextPlayer,
    executeDiceAttack,
  ]);

  const handleTerritoryClick = (tDef: TerritoryDef) => {
    if (winnerPlayer || currentPlayer?.isBot || !isMyTurn) return;
    const tState = territories[tDef.id];
    if (!tState) return;

    if (phase === 'RINFORZO') {
      if (tState.ownerId !== currentPlayer.id || reinforcementsLeft <= 0) return;
      tabletopSound.playTokenPlace();
      const nextTerr = {
        ...territories,
        [tDef.id]: { ...tState, armies: tState.armies + 1 },
      };
      const nextLeft = reinforcementsLeft - 1;
      const nextPhase: TurnPhase = nextLeft === 0 ? 'ATTACCO' : 'RINFORZO';
      setTerritories(nextTerr);
      setReinforcementsLeft(nextLeft);
      setPhase(nextPhase);
      if (isOnline) {
        void pushOnline(
          nextTerr,
          currentTurnIdx,
          nextPhase,
          nextLeft,
          lastCombat,
          battleLog,
          roundNumber,
          winnerPlayerId,
          objectivesByPlayer
        );
      }
      return;
    }

    if (phase === 'ATTACCO') {
      if (tState.ownerId === currentPlayer.id) {
        if (tState.armies < 2) {
          setBattleLog((prev) => [
            `${tDef.name} ha solo 1 armata: servono almeno 2 armate per lanciare un attacco.`,
            ...prev.slice(0, 14),
          ]);
          return;
        }
        setSelectedSourceId(tDef.id);
        setSelectedTargetId(null);
        return;
      }

      if (selectedSourceId) {
        const srcDef = TERRITORIES.find((t) => t.id === selectedSourceId);
        if (srcDef?.neighbors.includes(tDef.id)) {
          setSelectedTargetId(tDef.id);
        }
      }
      return;
    }

    if (phase === 'MANOVRA') {
      if (tState.ownerId !== currentPlayer.id) return;
      if (!selectedSourceId) {
        if (tState.armies >= 2) setSelectedSourceId(tDef.id);
        return;
      }
      if (selectedSourceId === tDef.id) {
        setSelectedSourceId(null);
        setSelectedTargetId(null);
        return;
      }
      const srcDef = TERRITORIES.find((t) => t.id === selectedSourceId);
      if (srcDef?.neighbors.includes(tDef.id)) {
        const srcState = territories[selectedSourceId];
        if (srcState && srcState.armies >= 2) {
          tabletopSound.playTokenPlace();
          const nextTerr = {
            ...territories,
            [selectedSourceId]: { ...srcState, armies: srcState.armies - 1 },
            [tDef.id]: { ...tState, armies: tState.armies + 1 },
          };
          const nextLog = [
            `${currentPlayer.name} sposta 1 armata da ${srcDef.name} a ${tDef.name}.`,
            ...battleLog.slice(0, 14),
          ];
          setTerritories(nextTerr);
          setBattleLog(nextLog);
          if (isOnline) {
            void pushOnline(
              nextTerr,
              currentTurnIdx,
              phase,
              reinforcementsLeft,
              lastCombat,
              nextLog,
              roundNumber,
              winnerPlayerId,
              objectivesByPlayer
            );
          }
        }
      }
    }
  };

  const connections = useMemo(() => {
    const pairs: { from: TerritoryDef; to: TerritoryDef; isWrap?: boolean }[] = [];
    const seen = new Set<string>();
    TERRITORIES.forEach((t) => {
      t.neighbors.forEach((nId) => {
        const key = [t.id, nId].sort().join('--');
        if (seen.has(key)) return;
        seen.add(key);
        const target = TERRITORIES.find((item) => item.id === nId);
        if (target) {
          const isWrap = Math.abs(t.x - target.x) > 450;
          pairs.push({ from: t, to: target, isWrap });
        }
      });
    });
    return pairs;
  }, []);

  const validTargetsForSelected = useMemo(() => {
    if (!selectedSourceId) return new Set<string>();
    const srcDef = TERRITORIES.find((t) => t.id === selectedSourceId);
    if (!srcDef) return new Set<string>();
    return new Set(
      srcDef.neighbors.filter((nId) => {
        const st = territories[nId];
        if (!st) return false;
        return phase === 'ATTACCO' ? st.ownerId !== currentPlayer?.id : st.ownerId === currentPlayer?.id;
      })
    );
  }, [selectedSourceId, territories, phase, currentPlayer]);

  const toggleMute = () => {
    const next = tabletopSound.toggleMute();
    setMuted(next);
  };

  const displayedObjective = useMemo(() => {
    if (isOnline && mySecret?.gameType === 'RISICO') {
      const p = mySecret.payload as { title?: string; description?: string };
      return { title: p.title || 'Obiettivo Segreto', description: p.description || '' };
    }
    const targetId = isOnline && currentUid ? currentUid : currentPlayer?.id;
    const objId = targetId ? objectivesByPlayer[targetId] : null;
    return OBJECTIVES_POOL.find((o) => o.id === objId) || OBJECTIVES_POOL[0];
  }, [isOnline, mySecret, currentUid, currentPlayer, objectivesByPlayer]);

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Game HUD */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-800">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackToLobby}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna al Salotto</span>
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="brass-plaque px-2.5 py-0.5 rounded text-[11px] font-mono-num font-bold tracking-wider uppercase">
                Plancia Tattica
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-100">
                Risico · Conquista Globale
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  Live {onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Round {roundNumber} · {activePlayers.length} Comandanti · Plancia Cartografica con Carrarmatini 3D e Dadi Fisici
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-900 border border-stone-800 text-xs">
            {(['RINFORZO', 'ATTACCO', 'MANOVRA'] as TurnPhase[]).map((pName, idx) => (
              <button
                key={pName}
                disabled={currentPlayer?.isBot || !isMyTurn || (pName === 'RINFORZO' && phase !== 'RINFORZO')}
                onClick={() => {
                  if (currentPlayer?.isBot || !isMyTurn) return;
                  if (pName === 'ATTACCO' && phase === 'RINFORZO' && reinforcementsLeft > 0) return;
                  setPhase(pName);
                  setSelectedSourceId(null);
                  setSelectedTargetId(null);
                  if (isOnline) {
                    void pushOnline(
                      territories,
                      currentTurnIdx,
                      pName,
                      reinforcementsLeft,
                      lastCombat,
                      battleLog,
                      roundNumber,
                      winnerPlayerId,
                      objectivesByPlayer
                    );
                  }
                }}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  phase === pName
                    ? 'bg-amber-500 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {idx + 1}. {pName}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowObjective((prev) => !prev)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-amber-500/50 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showObjective ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showObjective ? 'Nascondi Obiettivo' : 'Mio Obiettivo Segreto'}</span>
          </button>

          <button
            onClick={toggleMute}
            className="p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva audio' : 'Disattiva audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              onClick={() => void initMatch()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuova Mappa</span>
            </button>
          )}
        </div>
      </div>

      {/* Secret Objective Peek Drawer */}
      {showObjective && displayedObjective && (
        <div className="rounded-xl parchment-surface p-4 flex flex-wrap items-center justify-between gap-4 animate-card-reveal">
          <div>
            <div className="text-xs font-mono-num text-amber-400 font-bold">
              DISPACIO SEGRETO DEL COMANDO {isOnline ? '· VISIBILE SOLO SUL TUO TELEFONO' : `· ${currentPlayer?.name.toUpperCase()}`}
            </div>
            <div className="text-base font-display font-bold text-stone-100 mt-0.5">
              {displayedObjective.title}: {displayedObjective.description}
            </div>
          </div>
          <button
            onClick={() => setShowObjective(false)}
            className="px-3.5 py-1.5 rounded-lg brass-plaque text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sigilla Obiettivo
          </button>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 rounded-xl wood-walnut-frame p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#14100d] border border-stone-800">
            <div className="flex items-center gap-3">
              {currentPlayer && (
                <span className={`px-2.5 py-1 rounded text-xs font-semibold ${COLOR_STYLES[currentPlayer.color].badge}`}>
                  {currentPlayer.name} {currentPlayer.isBot ? '(Automa CPU)' : ''}
                </span>
              )}
              <span className="text-xs text-stone-300">
                {!isMyTurn
                  ? `In attesa delle mosse di ${currentPlayer?.name} dal suo telefono...`
                  : phase === 'RINFORZO'
                  ? `Fase 1 · Posiziona ${reinforcementsLeft} carri armati sui tuoi territori`
                  : phase === 'ATTACCO'
                  ? 'Fase 2 · Seleziona un tuo territorio (min 2 armate) e clicca un nemico confinante'
                  : 'Fase 3 · Trasferisci armate tra tuoi territori confinanti, poi chiudi il turno'}
              </span>
            </div>

            {!currentPlayer?.isBot && isMyTurn && (
              <div className="flex items-center gap-2">
                {phase === 'ATTACCO' && (
                  <button
                    onClick={() => {
                      setPhase('MANOVRA');
                      setSelectedSourceId(null);
                      setSelectedTargetId(null);
                      if (isOnline) {
                        void pushOnline(
                          territories,
                          currentTurnIdx,
                          'MANOVRA',
                          reinforcementsLeft,
                          lastCombat,
                          battleLog,
                          roundNumber,
                          winnerPlayerId,
                          objectivesByPlayer
                        );
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Fase Manovra</span>
                  </button>
                )}
                <button
                  onClick={() => advanceToNextPlayer(territories)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg brass-plaque text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Fine Turno</span>
                </button>
              </div>
            )}
          </div>

          {/* Illustrated Cartographic Board with Compass Rose, Parchment Grid & 3D Tank Miniatures */}
          <div className="relative w-full overflow-x-auto rounded-lg parchment-surface">
            <svg viewBox="0 0 960 500" className="w-full h-auto min-w-[680px] select-none" role="img" aria-label="Plancia Cartografica Globale di Risico">
              <defs>
                <radialGradient id="oceanParchment" cx="50%" cy="45%" r="65%">
                  <stop offset="0%" stopColor="#1e2923" />
                  <stop offset="65%" stopColor="#131c17" />
                  <stop offset="100%" stopColor="#0b110e" />
                </radialGradient>
              </defs>

              <rect x="0" y="0" width="960" height="500" fill="url(#oceanParchment)" />

              {/* Reticolo Cartografico Marittimo */}
              <g stroke="rgba(212, 163, 73, 0.08)" strokeWidth="1">
                <line x1="0" y1="100" x2="960" y2="100" />
                <line x1="0" y1="200" x2="960" y2="200" />
                <line x1="0" y1="300" x2="960" y2="300" />
                <line x1="0" y1="400" x2="960" y2="400" />
                <line x1="192" y1="0" x2="192" y2="500" />
                <line x1="384" y1="0" x2="384" y2="500" />
                <line x1="576" y1="0" x2="576" y2="500" />
                <line x1="768" y1="0" x2="768" y2="500" />
              </g>

              {/* Rosa dei Venti Cartografica (Compass Rose) in basso a sinistra */}
              <g transform="translate(76, 436)" opacity="0.45">
                <circle r="34" fill="none" stroke="#d4a349" strokeWidth="1.2" strokeDasharray="3 2" />
                <circle r="24" fill="none" stroke="#d4a349" strokeWidth="1" />
                <polygon points="0,-32 6,-8 32,0 6,8 0,32 -6,8 -32,0 -6,-8" fill="#d4a349" opacity="0.35" />
                <polygon points="0,-32 4,-6 0,0 -4,-6" fill="#f3cf7a" />
                <text x="0" y="-36" textAnchor="middle" fill="#f3cf7a" fontSize="9" fontWeight="700">N</text>
                <text x="38" y="3" textAnchor="middle" fill="#d4a349" fontSize="8">E</text>
                <text x="0" y="44" textAnchor="middle" fill="#d4a349" fontSize="8">S</text>
                <text x="-38" y="3" textAnchor="middle" fill="#d4a349" fontSize="8">W</text>
              </g>

              {/* Sagome Continentali Illustrate */}
              <rect x="45" y="45" width="275" height="310" rx="26" fill="rgba(217, 119, 6, 0.07)" stroke="rgba(217, 119, 6, 0.35)" strokeWidth="1.5" strokeDasharray="7 4" />
              <text x="65" y="68" fill="#fbbf24" fontSize="11" fontWeight="700" letterSpacing="1">ALLEANZA ATLANTICA (+3 CARRI)</text>

              <rect x="365" y="60" width="255" height="230" rx="26" fill="rgba(96, 165, 250, 0.07)" stroke="rgba(96, 165, 250, 0.35)" strokeWidth="1.5" strokeDasharray="7 4" />
              <text x="385" y="84" fill="#93c5fd" fontSize="11" fontWeight="700" letterSpacing="1">VECCHIO CONTINENTE (+4 CARRI)</text>

              <rect x="145" y="310" width="495" height="160" rx="26" fill="rgba(52, 211, 153, 0.07)" stroke="rgba(52, 211, 153, 0.35)" strokeWidth="1.5" strokeDasharray="7 4" />
              <text x="165" y="454" fill="#6ee7b7" fontSize="11" fontWeight="700" letterSpacing="1">BACINO DEL SUD (+3 CARRI)</text>

              <rect x="640" y="60" width="285" height="390" rx="26" fill="rgba(192, 132, 252, 0.07)" stroke="rgba(192, 132, 252, 0.35)" strokeWidth="1.5" strokeDasharray="7 4" />
              <text x="660" y="84" fill="#d8b4fe" fontSize="11" fontWeight="700" letterSpacing="1">IMPERO D&apos;ORIENTE (+4 CARRI)</text>

              {/* Rotte Navali e Frontiere Terrestri */}
              {connections.map(({ from, to, isWrap }, idx) => {
                if (isWrap) {
                  return (
                    <g key={idx} stroke="rgba(251, 191, 36, 0.45)" strokeWidth="2.2" strokeDasharray="4 4">
                      <line x1={from.x} y1={from.y} x2={15} y2={from.y} />
                      <line x1={to.x} y1={to.y} x2={945} y2={to.y} />
                      <text x="24" y={from.y - 8} fill="#fbbf24" fontSize="9">Rotta Bering</text>
                      <text x="890" y={to.y - 8} fill="#fbbf24" fontSize="9">Rotta Bering</text>
                    </g>
                  );
                }
                const isSelectedAttackLine =
                  (selectedSourceId === from.id && selectedTargetId === to.id) ||
                  (selectedSourceId === to.id && selectedTargetId === from.id);

                return (
                  <line
                    key={idx}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={isSelectedAttackLine ? '#fbbf24' : 'rgba(245, 222, 179, 0.25)'}
                    strokeWidth={isSelectedAttackLine ? '3.5' : '2'}
                    strokeDasharray={isSelectedAttackLine ? undefined : '6 5'}
                  />
                );
              })}

              {/* 16 Territori con Miniatura Carrarmatino 3D */}
              {TERRITORIES.map((tDef) => {
                const st = territories[tDef.id];
                const owner = activePlayers.find((p) => p.id === st?.ownerId) || activePlayers[0];
                const cStyle = COLOR_STYLES[owner?.color || 'amber'];
                const isSource = selectedSourceId === tDef.id;
                const isTarget = selectedTargetId === tDef.id;
                const isValidTarget = validTargetsForSelected.has(tDef.id);

                return (
                  <g
                    key={tDef.id}
                    transform={`translate(${tDef.x}, ${tDef.y})`}
                    onClick={() => handleTerritoryClick(tDef)}
                    className="cursor-pointer"
                  >
                    {(isSource || isTarget || isValidTarget) && (
                      <circle
                        r={isSource || isTarget ? 46 : 42}
                        fill="none"
                        stroke={isTarget ? '#ef4444' : isSource ? '#fbbf24' : '#fde68a'}
                        strokeWidth={isSource || isTarget ? '3.5' : '2'}
                        strokeDasharray={isValidTarget && !isTarget ? '5 3' : undefined}
                      />
                    )}

                    {/* Placca Territorio con Ombra */}
                    <rect
                      x="-54"
                      y="-27"
                      width="108"
                      height="56"
                      rx="12"
                      fill="rgba(0,0,0,0.5)"
                      transform="translate(0, 3)"
                    />
                    <rect
                      x="-54"
                      y="-27"
                      width="108"
                      height="54"
                      rx="12"
                      fill={cStyle.fill}
                      stroke={isSource ? '#fde047' : cStyle.border}
                      strokeWidth={isSource || isTarget ? '3' : '2'}
                    />

                    {/* Nome Territorio */}
                    <text x="0" y="-9" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">
                      {tDef.name}
                    </text>

                    {/* Badge Armate + Miniatura Carrarmatino 3D */}
                    <rect x="-44" y="0" width="88" height="21" rx="6" fill="rgba(0,0,0,0.5)" />

                    {/* Icona Carrarmatino Corazzato SVG */}
                    <g transform="translate(-36, 4)">
                      {/* Cingoli */}
                      <rect x="0" y="7" width="22" height="5" rx="2.5" fill="#1c1917" stroke={cStyle.tankLight} strokeWidth="0.8" />
                      {/* Scafo */}
                      <path d="M2 7 L5 3 L17 3 L20 7 Z" fill={cStyle.tankLight} />
                      {/* Torretta e Cannone */}
                      <rect x="7" y="0.5" width="7" height="3.5" rx="1.2" fill={cStyle.border} />
                      <line x1="14" y1="2" x2="23" y2="1.5" stroke={cStyle.tankLight} strokeWidth="1.6" strokeLinecap="round" />
                    </g>

                    <text x="12" y="15" textAnchor="middle" fill="#fef3c7" fontSize="12" fontWeight="800" fontFamily="JetBrains Mono, monospace">
                      ×{st?.armies ?? 0}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right Sidebar: Console Tattica & Vassoio Lancio Dadi 3D */}
        <div className="xl:col-span-4 space-y-5">
          <div className="rounded-xl wood-walnut-frame p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <Swords className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-display font-semibold text-stone-100">
                  Console Tattica · {phase}
                </h2>
              </div>
              <span className="brass-plaque px-2 py-0.5 rounded text-xs font-mono-num font-bold">
                {currentPlayer?.name}
              </span>
            </div>

            {phase === 'RINFORZO' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-lg bg-baize-felt border border-emerald-800/60 flex items-center justify-between">
                  <span className="text-xs text-stone-200">Carri armati da schierare:</span>
                  <span className="text-xl font-mono-num font-extrabold text-amber-300">+{reinforcementsLeft}</span>
                </div>
                <p className="text-xs text-stone-400 leading-relaxed">
                  {isMyTurn
                    ? 'Tocca i tuoi territori sulla plancia per schierare 1 carro armato alla volta.'
                    : `Attendi che ${currentPlayer?.name} schieri i rinforzi.`}
                </p>
              </div>
            )}

            {phase === 'ATTACCO' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-lg bg-[#14100d] border border-stone-800">
                    <div className="text-stone-400">Da Territorio:</div>
                    <div className="font-semibold text-stone-100 mt-1 truncate">
                      {selectedSourceId ? TERRITORIES.find((t) => t.id === selectedSourceId)?.name : 'Tocca tuo territorio'}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#14100d] border border-stone-800">
                    <div className="text-stone-400">Verso Bersaglio:</div>
                    <div className="font-semibold text-stone-100 mt-1 truncate">
                      {selectedTargetId ? TERRITORIES.find((t) => t.id === selectedTargetId)?.name : 'Tocca nemico vicino'}
                    </div>
                  </div>
                </div>

                <button
                  disabled={
                    !isMyTurn ||
                    !selectedSourceId ||
                    !selectedTargetId ||
                    (territories[selectedSourceId]?.armies ?? 0) < 2
                  }
                  onClick={() => {
                    if (selectedSourceId && selectedTargetId) {
                      executeDiceAttack(selectedSourceId, selectedTargetId, territories);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-35 text-white font-bold text-xs shadow-lg transition-colors cursor-pointer"
                >
                  <Dices className="w-4 h-4" />
                  <span>Lancia Dadi Fisici nel Vassoio (3 vs 2)</span>
                </button>
              </div>
            )}

            {phase === 'MANOVRA' && (
              <div className="space-y-3 text-xs text-stone-300">
                <p className="leading-relaxed">
                  Tocca un tuo territorio (min 2 carri) e poi un tuo territorio confinante per spostare armate.
                </p>
                {isMyTurn && (
                  <button
                    onClick={() => advanceToNextPlayer(territories)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs transition-all cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>Concludi Turno e Passa Comando</span>
                  </button>
                )}
              </div>
            )}

            {/* Vassoio di Lancio in Feltro con Dadi 3D Animati */}
            {lastCombat && (
              <div className="pt-3 border-t border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-300 font-semibold">
                    {lastCombat.fromTerritory} &rarr; {lastCombat.toTerritory}
                  </span>
                  {lastCombat.conquered && (
                    <span className="brass-plaque px-2 py-0.5 rounded text-[11px] font-bold">
                      TERRITORIO CONQUISTATO!
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-baize-felt baize-stitched border border-amber-900/50">
                  <div>
                    <div className="text-[11px] text-red-300 font-semibold mb-2">
                      Attacco ({lastCombat.attackerName})
                    </div>
                    <div className="flex items-center gap-1.5">
                      {lastCombat.attackDice.map((val, i) => (
                        <PhysicalDie3D
                          key={`atk-${diceRollSeq}-${i}`}
                          value={val}
                          side="ATTACK"
                          rollKey={diceRollSeq * 10 + i}
                        />
                      ))}
                    </div>
                    <div className="text-[11px] text-red-200 font-mono-num mt-2">
                      Perdite: -{lastCombat.attackerLosses} carri
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-blue-300 font-semibold mb-2">
                      Difesa ({lastCombat.defenderName})
                    </div>
                    <div className="flex items-center gap-1.5">
                      {lastCombat.defenseDice.map((val, i) => (
                        <PhysicalDie3D
                          key={`def-${diceRollSeq}-${i}`}
                          value={val}
                          side="DEFENSE"
                          rollKey={diceRollSeq * 20 + i}
                        />
                      ))}
                    </div>
                    <div className="text-[11px] text-blue-200 font-mono-num mt-2">
                      Perdite: -{lastCombat.defenderLosses} carri
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl wood-walnut-frame p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold text-stone-100">Forze Corazzate in Campo</h3>
              <Shield className="w-4 h-4 text-amber-400" />
            </div>
            <div className="space-y-2">
              {activePlayers.map((p, idx) => {
                const terrCount = Object.values(territories).filter((t) => t.ownerId === p.id).length;
                const armyCount = Object.values(territories)
                  .filter((t) => t.ownerId === p.id)
                  .reduce((acc, t) => acc + t.armies, 0);
                const isTurn = idx === currentTurnIdx % activePlayers.length;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between p-2.5 rounded-lg border text-xs ${
                      isTurn ? 'bg-baize-felt border-amber-400/80' : 'bg-[#14100d]/80 border-stone-800/80'
                    }`}
                  >
                    <span className={`px-2 py-0.5 rounded font-semibold ${COLOR_STYLES[p.color].badge}`}>
                      {p.name}
                    </span>
                    <div className="font-mono-num text-stone-200">
                      {terrCount} Territori · {armyCount} Carri
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl wood-walnut-frame p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold text-stone-100">Bollettino Strategico</h3>
              <PlusCircle className="w-3.5 h-3.5 text-stone-500" />
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-xs font-mono-num text-stone-300">
              {battleLog.map((entry, idx) => (
                <div key={idx} className="py-1.5 border-b border-stone-800/70 last:border-none">
                  {entry}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {winnerPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl wood-walnut-frame p-6 shadow-2xl text-center space-y-4">
            <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
            <h2 className="text-2xl font-display font-bold text-amber-300">
              Vittoria Strategica di {winnerPlayer.name}!
            </h2>
            <p className="text-sm text-stone-300">
              Il comandante {winnerPlayer.name} ha raggiunto il proprio Obiettivo Segreto in {roundNumber} round.
            </p>
            <div className="flex items-center gap-3 pt-2">
              {isHost && (
                <button
                  onClick={() => void initMatch()}
                  className="flex-1 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
                >
                  Nuova Campagna
                </button>
              )}
              <button
                onClick={onBackToLobby}
                className="flex-1 py-2.5 px-4 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium text-xs cursor-pointer"
              >
                Torna al Salotto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
