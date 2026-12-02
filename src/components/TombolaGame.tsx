import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Shuffle,
  BookOpen,
  Search,
  X,
  Wifi,
  Coins,
  Plus,
  Minus,
  Check,
  Lock,
  Unlock,
  Crown,
  Eye,
  LayoutGrid,
  Users,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { SMORFIA_NAPOLETANA } from '../data/smorfiaNapoletana';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc } from '../services/roomService';
import { MobileCollapsible } from './MobileCollapsible';

interface TombolaGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onSetLocalPlayerCount?: (count: number) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
  onMutateGameState?: (
    mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
  ) => Promise<Record<string, unknown> | null>;
}

type PrizeTier = 'AMBO' | 'TERNA' | 'QUATERNA' | 'CINQUINA' | 'TOMBOLA';
type MarkerStyle = 'BEAN' | 'CHIP';
type TombolaPhase = 'BUYING' | 'PLAYING' | 'ROUND_OVER';

interface PrizeRecord {
  tier: PrizeTier;
  label: string;
  targetCount: number;
  coins: number;
  winnerName: string | null;
  winnerPlayerId: string | null;
  winningNumbers: number[];
  cardId: string | null;
  cardSerialLabel?: string | null;
}

interface FirestoreCardRecord {
  id: string;
  serialNumber: number;
  seriesNumber: number;
  playerId: string;
  playerName: string;
  r0: number[];
  r1: number[];
  r2: number[];
  marked: number[];
}

interface LastPrizeClaim {
  seq: number;
  tier: PrizeTier;
  winnerName: string;
  coins: number;
  winningNumbers: number[];
  cardLabel: string;
}

interface TombolaState {
  kind: 'TOMBOLA';
  roundNumber: number;
  phase: TombolaPhase;
  startingTokens: number;
  cardCost: number;
  maxCardsPerPlayer: number;
  autoBeanMode: boolean;
  deckSeed: number;
  nextSerialNumber: number;
  tokensByPlayer: Record<string, number>;
  tabelloneOwnerId: string | null;
  tabelloneMarked: number[];
  readyPlayers: string[];
  drawnNumbers: number[];
  cards: FirestoreCardRecord[];
  prizes: PrizeRecord[];
  potTokens: number;
  announcement: string;
  drawSeq: number;
  lastPrizeClaim: LastPrizeClaim | null;
}

interface ClaimablePrizeCandidate {
  tier: PrizeTier;
  coins: number;
  cardId: string;
  cardLabel: string;
  winningNumbers: number[];
}

interface PendingParticipant {
  playerId: string;
  playerName: string;
  isBot: boolean;
  openCardCells: number;
  openTabelloneCells: number;
  totalOpen: number;
}

const PRIZE_TEMPLATES: { tier: PrizeTier; label: string; targetCount: number; weight: number }[] = [
  { tier: 'AMBO', label: '2 numeri in riga', targetCount: 2, weight: 0.1 },
  { tier: 'TERNA', label: '3 numeri in riga', targetCount: 3, weight: 0.15 },
  { tier: 'QUATERNA', label: '4 numeri in riga', targetCount: 4, weight: 0.2 },
  { tier: 'CINQUINA', label: '5 numeri in riga', targetCount: 5, weight: 0.25 },
  { tier: 'TOMBOLA', label: 'Tutti i 15 numeri', targetCount: 15, weight: 0.3 },
];

// 6 Cartelle Madre del Tabellone Napoletano (ciascuna: 3 righe × 5 colonne = 15 numeri)
const TABELLONE_BLOCKS: number[][][] = [
  [
    [1, 2, 3, 4, 5],
    [11, 12, 13, 14, 15],
    [21, 22, 23, 24, 25],
  ],
  [
    [6, 7, 8, 9, 10],
    [16, 17, 18, 19, 20],
    [26, 27, 28, 29, 30],
  ],
  [
    [31, 32, 33, 34, 35],
    [41, 42, 43, 44, 45],
    [51, 52, 53, 54, 55],
  ],
  [
    [36, 37, 38, 39, 40],
    [46, 47, 48, 49, 50],
    [56, 57, 58, 59, 60],
  ],
  [
    [61, 62, 63, 64, 65],
    [71, 72, 73, 74, 75],
    [81, 82, 83, 84, 85],
  ],
  [
    [66, 67, 68, 69, 70],
    [76, 77, 78, 79, 80],
    [86, 87, 88, 89, 90],
  ],
];

const DEFAULT_STARTING_TOKENS = 100;
const DEFAULT_CARD_COST = 10;
const DEFAULT_MAX_CARDS = 10;
const MAX_DECK_SERIAL = 96; // 16 Serie classiche da 6 cartelle ciascuna

function formatCardSerial(serialNumber: number): string {
  return `N° ${String(serialNumber).padStart(2, '0')}`;
}

function formatCardFullLabel(card: FirestoreCardRecord, fallbackIdx: number): string {
  const sn = typeof card.serialNumber === 'number' && card.serialNumber > 0 ? card.serialNumber : fallbackIdx + 1;
  const ser =
    typeof card.seriesNumber === 'number' && card.seriesNumber > 0
      ? card.seriesNumber
      : Math.floor((sn - 1) / 6) + 1;
  return `Cartella ${formatCardSerial(sn)} · Serie ${ser}`;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Genera una Serie autentica di 6 cartelle napoletane: contiene TUTTI i 90 numeri (1–90) senza alcuna ripetizione
function generateSixCardSeriesGrids(deckSeed: number, seriesNumber: number): number[][][] {
  const rng = mulberry32((deckSeed ^ Math.imul(seriesNumber, 2654435761)) >>> 0);
  const colSizes = [9, 10, 10, 10, 10, 10, 10, 10, 11];
  const counts: number[][] = Array.from({ length: 6 }, () => Array(9).fill(1));
  const cardDeficit = Array(6).fill(6);

  for (let c = 0; c < 9; c++) {
    const extra = colSizes[c] - 6;
    const order = shuffleWithRng([0, 1, 2, 3, 4, 5], rng).sort(
      (a, b) => cardDeficit[b] - cardDeficit[a]
    );
    for (let i = 0; i < extra; i++) {
      const cardIdx = order[i];
      counts[cardIdx][c] += 1;
      cardDeficit[cardIdx] -= 1;
    }
  }

  for (let step = 0; step < 36; step++) {
    const c1 = Math.floor(rng() * 6);
    const c2 = Math.floor(rng() * 6);
    if (c1 === c2) continue;
    const colA = Math.floor(rng() * 9);
    const colB = Math.floor(rng() * 9);
    if (colA === colB) continue;
    if (
      counts[c1][colA] < 3 &&
      counts[c1][colB] > 0 &&
      counts[c2][colA] > 0 &&
      counts[c2][colB] < 3
    ) {
      counts[c1][colA]++;
      counts[c1][colB]--;
      counts[c2][colA]--;
      counts[c2][colB]++;
    }
  }

  const colPools: number[][] = colSizes.map((_, col) => {
    const min = col === 0 ? 1 : col * 10;
    const max = col === 8 ? 90 : col * 10 + 9;
    const pool: number[] = [];
    for (let n = min; n <= max; n++) pool.push(n);
    return shuffleWithRng(pool, rng);
  });
  const colCursor = Array(9).fill(0);

  return counts.map((cardColCounts) => {
    const grid: number[][] = [Array(9).fill(-1), Array(9).fill(-1), Array(9).fill(-1)];
    const rowRemaining = [5, 5, 5];

    const colOrder = shuffleWithRng([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).sort(
      (a, b) => cardColCounts[b] - cardColCounts[a]
    );

    for (const col of colOrder) {
      const k = cardColCounts[col];
      if (k === 0) continue;

      const nums = colPools[col]
        .slice(colCursor[col], colCursor[col] + k)
        .sort((a, b) => a - b);
      colCursor[col] += k;

      const chosenRows = shuffleWithRng([0, 1, 2], rng)
        .sort((a, b) => rowRemaining[b] - rowRemaining[a])
        .slice(0, k)
        .sort((a, b) => a - b);

      chosenRows.forEach((r, idx) => {
        grid[r][col] = nums[idx];
        rowRemaining[r] -= 1;
      });
    }

    return grid;
  });
}

function createCardFromDeck(
  deckSeed: number,
  serialNumber: number,
  roundNumber: number,
  playerId: string,
  playerName: string
): FirestoreCardRecord {
  const seriesNumber = Math.floor((serialNumber - 1) / 6) + 1;
  const slotInSeries = (serialNumber - 1) % 6;
  const seriesGrids = generateSixCardSeriesGrids(deckSeed, seriesNumber);
  const grid = seriesGrids[slotInSeries];

  return {
    id: `R${roundNumber}-SN${String(serialNumber).padStart(2, '0')}-${playerId.slice(0, 6)}`,
    serialNumber,
    seriesNumber,
    playerId,
    playerName,
    r0: grid[0],
    r1: grid[1],
    r2: grid[2],
    marked: [],
  };
}

function allocateNextSerial(usedCards: FirestoreCardRecord[], startCursor: number): number | null {
  const usedSet = new Set(usedCards.map((c) => c.serialNumber));
  for (let offset = 0; offset < MAX_DECK_SERIAL; offset++) {
    const candidate = ((startCursor - 1 + offset) % MAX_DECK_SERIAL) + 1;
    if (!usedSet.has(candidate)) return candidate;
  }
  return null;
}

function buildPrizesForPot(pot: number, existing?: PrizeRecord[]): PrizeRecord[] {
  const safePot = Math.max(0, Math.round(pot));
  let assigned = 0;

  return PRIZE_TEMPLATES.map((tpl, idx) => {
    const prev = existing?.find((p) => p.tier === tpl.tier);
    let coins = 0;
    if (safePot > 0) {
      if (idx === PRIZE_TEMPLATES.length - 1) {
        coins = Math.max(1, safePot - assigned);
      } else {
        coins = Math.max(1, Math.round(safePot * tpl.weight));
        if (assigned + coins >= safePot) {
          coins = Math.max(0, safePot - assigned - (PRIZE_TEMPLATES.length - 1 - idx));
        }
      }
      assigned += coins;
    }

    return {
      tier: tpl.tier,
      label: tpl.label,
      targetCount: tpl.targetCount,
      coins,
      winnerName: prev?.winnerName ?? null,
      winnerPlayerId: prev?.winnerPlayerId ?? null,
      winningNumbers: prev?.winningNumbers ?? [],
      cardId: prev?.cardId ?? null,
      cardSerialLabel: prev?.cardSerialLabel ?? null,
    };
  });
}

function getCardNumbers(card: FirestoreCardRecord): number[] {
  return [...card.r0, ...card.r1, ...card.r2].filter((n) => n > 0);
}

function getCardRows(card: FirestoreCardRecord): number[][] {
  return [
    card.r0.filter((n) => n > 0),
    card.r1.filter((n) => n > 0),
    card.r2.filter((n) => n > 0),
  ];
}

function createInitialTombolaState(
  players: TablePlayer[],
  options?: {
    roundNumber?: number;
    startingTokens?: number;
    cardCost?: number;
    maxCardsPerPlayer?: number;
    autoBeanMode?: boolean;
    existingTokens?: Record<string, number>;
  }
): TombolaState {
  const startingTokens = options?.startingTokens ?? DEFAULT_STARTING_TOKENS;
  const cardCost = options?.cardCost ?? DEFAULT_CARD_COST;
  const maxCardsPerPlayer = options?.maxCardsPerPlayer ?? DEFAULT_MAX_CARDS;
  const roundNumber = options?.roundNumber ?? 1;
  const autoBeanMode = options?.autoBeanMode ?? false;

  const tokensByPlayer: Record<string, number> = { ...(options?.existingTokens || {}) };
  players.forEach((p) => {
    if (typeof tokensByPlayer[p.id] !== 'number') {
      tokensByPlayer[p.id] = startingTokens;
    }
  });

  const deckSeed = Math.floor(1 + Math.random() * 900_000_000);
  let nextSerialNumber = 1;

  // In locale, i bot comprano automaticamente cartelle con numero di serie unico
  const cards: FirestoreCardRecord[] = [];
  const readyPlayers: string[] = [];
  let potTokens = 0;

  players.forEach((p) => {
    if (!p.isBot) return;
    const affordable = Math.floor((tokensByPlayer[p.id] ?? 0) / cardCost);
    const botCount = Math.min(2, maxCardsPerPlayer, affordable);
    if (botCount > 0) {
      for (let i = 0; i < botCount; i++) {
        const sn = allocateNextSerial(cards, nextSerialNumber);
        if (sn === null) break;
        cards.push(createCardFromDeck(deckSeed, sn, roundNumber, p.id, p.name));
        nextSerialNumber = (sn % MAX_DECK_SERIAL) + 1;
      }
      tokensByPlayer[p.id] -= botCount * cardCost;
      potTokens += botCount * cardCost;
      readyPlayers.push(p.id);
    }
  });

  return {
    kind: 'TOMBOLA',
    roundNumber,
    phase: 'BUYING',
    startingTokens,
    cardCost,
    maxCardsPerPlayer,
    autoBeanMode,
    deckSeed,
    nextSerialNumber,
    tokensByPlayer,
    tabelloneOwnerId: null,
    tabelloneMarked: [],
    readyPlayers,
    drawnNumbers: [],
    cards,
    prizes: buildPrizesForPot(potTokens),
    potTokens,
    announcement:
      roundNumber === 1
        ? 'Scegli fino a 10 cartelle numerate in serie (oppure prendi il Tabellone) prima di iniziare.'
        : `Turno #${roundNumber}: acquista le nuove cartelle numerate con i tuoi gettoni rimasti.`,
    drawSeq: 0,
    lastPrizeClaim: null,
  };
}

function isTombolaState(raw: Record<string, unknown> | undefined): raw is Record<string, unknown> & TombolaState {
  return Boolean(
    raw &&
      raw.kind === 'TOMBOLA' &&
      typeof raw.phase === 'string' &&
      typeof raw.cardCost === 'number' &&
      raw.tokensByPlayer &&
      typeof raw.tokensByPlayer === 'object'
  );
}

function computePendingParticipants(
  state: TombolaState,
  players: TablePlayer[]
): PendingParticipant[] {
  if (state.phase !== 'PLAYING' || state.drawnNumbers.length === 0 || state.autoBeanMode) {
    return [];
  }

  const drawnSet = new Set(state.drawnNumbers);
  const tabelloneMarkedSet = new Set(state.tabelloneMarked);
  const byPlayer = new Map<string, PendingParticipant>();

  const getEntry = (pid: string, fallbackName: string): PendingParticipant => {
    const existing = byPlayer.get(pid);
    if (existing) return existing;
    const p = players.find((pl) => pl.id === pid);
    const entry: PendingParticipant = {
      playerId: pid,
      playerName: p?.name || fallbackName,
      isBot: Boolean(p?.isBot),
      openCardCells: 0,
      openTabelloneCells: 0,
      totalOpen: 0,
    };
    byPlayer.set(pid, entry);
    return entry;
  };

  for (const card of state.cards) {
    const markedSet = new Set(card.marked);
    let openOnCard = 0;
    for (const num of getCardNumbers(card)) {
      if (drawnSet.has(num) && !markedSet.has(num)) {
        openOnCard++;
      }
    }
    if (openOnCard > 0) {
      const entry = getEntry(card.playerId, card.playerName);
      entry.openCardCells += openOnCard;
      entry.totalOpen += openOnCard;
    }
  }

  if (state.tabelloneOwnerId) {
    let openTab = 0;
    for (const num of state.drawnNumbers) {
      if (!tabelloneMarkedSet.has(num)) {
        openTab++;
      }
    }
    if (openTab > 0) {
      const owner = players.find((p) => p.id === state.tabelloneOwnerId);
      const entry = getEntry(state.tabelloneOwnerId, owner?.name || 'Tabelloniere');
      entry.openTabelloneCells += openTab;
      entry.totalOpen += openTab;
    }
  }

  return Array.from(byPlayer.values()).filter((e) => e.totalOpen > 0);
}

function findClaimablePrizeForPlayer(
  state: TombolaState,
  playerId: string
): ClaimablePrizeCandidate | null {
  if (state.phase !== 'PLAYING') return null;

  const nextUnclaimed = state.prizes.find((p) => p.winnerName === null);
  if (!nextUnclaimed) return null;

  const myCards = state.cards.filter((c) => c.playerId === playerId);
  const tabMarkedSet = new Set(state.tabelloneMarked);

  interface CheckBoard {
    id: string;
    label: string;
    rows: number[][];
    markedSet: Set<number>;
  }

  const boards: CheckBoard[] = myCards.map((c, idx) => ({
    id: c.id,
    label: formatCardFullLabel(c, idx),
    rows: getCardRows(c),
    markedSet: new Set(c.marked),
  }));

  if (state.tabelloneOwnerId === playerId) {
    TABELLONE_BLOCKS.forEach((block, bIdx) => {
      boards.push({
        id: `TABELLONE-B${bIdx + 1}`,
        label: `Tabellone · Blocco ${bIdx + 1}`,
        rows: block,
        markedSet: tabMarkedSet,
      });
    });
  }

  if (nextUnclaimed.tier !== 'TOMBOLA') {
    for (const board of boards) {
      for (const rowNums of board.rows) {
        const markedRow = rowNums.filter((n) => board.markedSet.has(n));
        if (markedRow.length >= nextUnclaimed.targetCount) {
          return {
            tier: nextUnclaimed.tier,
            coins: nextUnclaimed.coins,
            cardId: board.id,
            cardLabel: board.label,
            winningNumbers: markedRow,
          };
        }
      }
    }
    return null;
  }

  for (const board of boards) {
    const allNums = board.rows.flat();
    const markedAll = allNums.filter((n) => board.markedSet.has(n));
    if (markedAll.length === 15) {
      return {
        tier: 'TOMBOLA',
        coins: nextUnclaimed.coins,
        cardId: board.id,
        cardLabel: board.label,
        winningNumbers: markedAll,
      };
    }
  }

  return null;
}

interface PendingPrizeClaimant {
  playerId: string;
  playerName: string;
  isBot: boolean;
  prize: ClaimablePrizeCandidate;
}

function findAllPendingPrizeClaims(
  state: TombolaState,
  players: TablePlayer[]
): PendingPrizeClaimant[] {
  if (state.phase !== 'PLAYING') return [];
  const results: PendingPrizeClaimant[] = [];
  const seenIds = new Set<string>();

  const participants: { id: string; name: string; isBot: boolean }[] = players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: Boolean(p.isBot),
  }));

  for (const c of state.cards) {
    if (!participants.some((x) => x.id === c.playerId)) {
      participants.push({ id: c.playerId, name: c.playerName, isBot: false });
    }
  }
  if (state.tabelloneOwnerId && !participants.some((x) => x.id === state.tabelloneOwnerId)) {
    participants.push({ id: state.tabelloneOwnerId, name: 'Tabelloniere', isBot: false });
  }

  for (const participant of participants) {
    if (seenIds.has(participant.id)) continue;
    seenIds.add(participant.id);
    const claimable = findClaimablePrizeForPlayer(state, participant.id);
    if (claimable) {
      results.push({
        playerId: participant.id,
        playerName: participant.name,
        isBot: participant.isBot,
        prize: claimable,
      });
    }
  }

  return results;
}

function applyPrizeClaim(
  state: TombolaState,
  playerId: string,
  playerName: string
): {
  nextState: TombolaState;
  claimed: LastPrizeClaim;
  tombolaWinnerId: string | null;
} | null {
  const candidate = findClaimablePrizeForPlayer(state, playerId);
  if (!candidate) return null;

  const nextPrizes = state.prizes.map((pr) =>
    pr.tier === candidate.tier
      ? {
          ...pr,
          winnerName: playerName,
          winnerPlayerId: playerId,
          winningNumbers: candidate.winningNumbers,
          cardId: candidate.cardId,
          cardSerialLabel: candidate.cardLabel,
        }
      : pr
  );

  const nextTokens = {
    ...state.tokensByPlayer,
    [playerId]: (state.tokensByPlayer[playerId] ?? state.startingTokens) + candidate.coins,
  };

  const nextSeq = (state.lastPrizeClaim?.seq ?? 0) + 1;
  const claimed: LastPrizeClaim = {
    seq: nextSeq,
    tier: candidate.tier,
    winnerName: playerName,
    coins: candidate.coins,
    winningNumbers: candidate.winningNumbers,
    cardLabel: candidate.cardLabel,
  };

  const isTombola = candidate.tier === 'TOMBOLA';
  const announcement = isTombola
    ? `TOMBOLA! ${playerName} ha rivendicato la Tombola su ${candidate.cardLabel} (+${candidate.coins} gettoni)!`
    : `${playerName} ha rivendicato ${candidate.tier} (+${candidate.coins} gettoni) su ${candidate.cardLabel}!`;

  return {
    nextState: {
      ...state,
      prizes: nextPrizes,
      tokensByPlayer: nextTokens,
      phase: isTombola ? 'ROUND_OVER' : state.phase,
      announcement,
      lastPrizeClaim: claimed,
    },
    claimed,
    tombolaWinnerId: isTombola ? playerId : null,
  };
}

// Configurazione deterministica dei 36 coriandoli per l'animazione festosa
const CONFETTI_PIECES = Array.from({ length: 36 }, (_, idx) => {
  const colors = ['#fbbf24', '#ef4444', '#10b981', '#fef3c7', '#f59e0b', '#fb7185'];
  const left = 4 + ((idx * 29) % 92);
  const dx = ((idx % 7) - 3) * 28;
  const rot = (idx % 2 === 0 ? 1 : -1) * (360 + ((idx * 67) % 420));
  const dur = 1.9 + ((idx * 17) % 12) * 0.12;
  const delay = (idx % 9) * 0.06;
  const isRibbon = idx % 3 === 0;
  return {
    id: idx,
    color: colors[idx % colors.length],
    left: `${left}%`,
    dx: `${dx}px`,
    rot: `${rot}deg`,
    dur: `${dur.toFixed(2)}s`,
    delay: `${delay.toFixed(2)}s`,
    width: isRibbon ? 12 : 8,
    height: isRibbon ? 5 : 8,
    rounded: idx % 4 === 0 ? '9999px' : '2px',
  };
});

// Overlay festoso (Coriandoli + Bagliore Dorato) alla rivendicazione di un premio
const PrizeCelebrationOverlay: React.FC<{
  claim: LastPrizeClaim;
  onDismiss: () => void;
}> = ({ claim, onDismiss }) => (
  <div
    className="fixed inset-0 z-50 pointer-events-none flex items-start justify-center pt-16 sm:pt-20 px-4 overflow-hidden"
    role="status"
    aria-live="polite"
  >
    {/* Pioggia di Coriandoli */}
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      {CONFETTI_PIECES.map((piece) => (
        <span
          key={`${claim.seq}-${piece.id}`}
          className="absolute top-0 animate-confetti-piece"
          style={
            {
              left: piece.left,
              width: `${piece.width}px`,
              height: `${piece.height}px`,
              backgroundColor: piece.color,
              borderRadius: piece.rounded,
              '--confetti-dx': piece.dx,
              '--confetti-rot': piece.rot,
              '--confetti-dur': piece.dur,
              '--confetti-delay': piece.delay,
            } as React.CSSProperties
          }
        />
      ))}
    </div>

    {/* Medaglione Centrale con Bagliore Dorato */}
    <div className="relative pointer-events-auto animate-prize-pop max-w-md w-full">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-3xl bg-amber-400/25 blur-2xl animate-prize-aura"
      />
      <div className="relative rounded-2xl wood-walnut-frame p-1.5 shadow-[0_0_55px_rgba(245,158,11,0.45)]">
        <div className="rounded-xl bg-baize-felt baize-stitched px-6 py-5 text-center space-y-2.5 border border-amber-400/50">
          <button
            onClick={onDismiss}
            className="absolute top-3 right-3 p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-black/30 cursor-pointer"
            aria-label="Chiudi celebrazione"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full brass-plaque mx-auto shadow-[0_0_24px_rgba(251,191,36,0.6)]">
            <Trophy className="w-6 h-6 text-stone-950" />
          </div>

          <div className="text-xs font-mono-num uppercase tracking-widest text-amber-300 font-bold">
            Premio Rivendicato!
          </div>

          <div className="text-3xl sm:text-4xl font-display font-extrabold text-amber-200 tracking-tight drop-shadow">
            {claim.tier}!
          </div>

          <p className="text-sm text-stone-100">
            <strong className="text-amber-300">{claim.winnerName}</strong> vince{' '}
            <strong className="font-mono-num text-emerald-300">+{claim.coins} gettoni</strong>
          </p>

          <div className="text-xs text-stone-300">
            <span>{claim.cardLabel}</span>
            <span className="mx-1.5" aria-hidden="true">&middot;</span>
            <span className="font-mono-num text-amber-200">
              [{claim.winningNumbers.slice(0, 6).join(', ')}
              {claim.winningNumbers.length > 6 ? '…' : ''}]
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
);

// Illustrazione SVG del Panariello di Vimini Napoletano
const WickerPanarielloSvg: React.FC<{ isShaking: boolean }> = ({ isShaking }) => (
  <svg
    viewBox="0 0 64 64"
    className={`w-12 h-12 shrink-0 drop-shadow-md ${isShaking ? 'animate-panariello' : ''}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="wickerBody" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#d99b4e" />
        <stop offset="55%" stopColor="#a86d28" />
        <stop offset="100%" stopColor="#6e4212" />
      </linearGradient>
      <linearGradient id="wickerRim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f2c47e" />
        <stop offset="100%" stopColor="#9c6221" />
      </linearGradient>
    </defs>
    <path
      d="M18 22 C18 9, 46 9, 46 22"
      fill="none"
      stroke="url(#wickerRim)"
      strokeWidth="4"
      strokeLinecap="round"
    />
    <path
      d="M12 24 L52 24 L46 54 C45 57, 39 59, 32 59 C25 59, 19 57, 18 54 Z"
      fill="url(#wickerBody)"
      stroke="#52300b"
      strokeWidth="2"
    />
    <path d="M14 32 Q32 35 50 32" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    <path d="M16 40 Q32 43 48 40" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    <path d="M17 48 Q32 51 47 48" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    <line x1="24" y1="25" x2="25" y2="57" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    <line x1="32" y1="25" x2="32" y2="58" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    <line x1="40" y1="25" x2="39" y2="57" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    <rect x="10" y="21" width="44" height="6" rx="3" fill="url(#wickerRim)" stroke="#52300b" strokeWidth="1.5" />
  </svg>
);

// Fagiolo Secco 3D SVG o Gettone Rosso Traslucido posato sulla casella
const CartellaMarkerOverlay: React.FC<{ num: number; style: MarkerStyle }> = ({ num, style }) => {
  const angle = ((num * 19) % 28) - 14;
  if (style === 'CHIP') {
    return (
      <span
        aria-hidden="true"
        style={{ transform: `rotate(${angle}deg)` }}
        className="pointer-events-none absolute inset-1 rounded-full bg-red-600/75 border-2 border-red-300/80 shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),0_3px_6px_rgba(0,0,0,0.45)] flex items-center justify-center"
      >
        <span className="w-2 h-2 rounded-full bg-red-200/40" />
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 36 26"
      style={{ transform: `rotate(${angle}deg)` }}
      className="pointer-events-none w-7 h-5 absolute bottom-0.5 right-0.5 drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)] opacity-90"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`beanGrad-${num}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#d89b6a" />
          <stop offset="55%" stopColor="#8c4a27" />
          <stop offset="100%" stopColor="#4f2410" />
        </radialGradient>
      </defs>
      <path
        d="M8 5 C15 2, 27 3, 31 9 C35 15, 31 23, 23 23 C17 23, 15 19, 11 20 C6 21, 2 16, 3 10 C4 7, 6 6, 8 5 Z"
        fill={`url(#beanGrad-${num})`}
        stroke="#3b1909"
        strokeWidth="1.2"
      />
      <circle cx="13" cy="10" r="1.4" fill="#421808" opacity="0.65" />
      <circle cx="22" cy="14" r="1.8" fill="#421808" opacity="0.65" />
      <circle cx="25" cy="9" r="1.1" fill="#421808" opacity="0.55" />
      <path d="M10 8 Q18 6 24 9" stroke="#f7dfc6" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity="0.65" />
    </svg>
  );
};

export const TombolaGame: React.FC<TombolaGameProps> = ({
  players: rawPlayers,
  onBackToLobby,
  onRecordWin,
  onSetLocalPlayerCount,
  onlineRoom,
  currentUid,
  onPushGameState,
  onMutateGameState,
}) => {
  const isOnline = Boolean(onlineRoom && (onMutateGameState || onPushGameState));
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  // Regola 1 Telefono = 1 Singolo Giocatore Umano:
  // In modalità locale solo il proprietario del telefono è umano, tutti gli altri sono Automa CPU.
  const myPhonePlayerId = useMemo(() => {
    if (isOnline && currentUid) return currentUid;
    const firstHuman = rawPlayers.find((p) => !p.isBot);
    return firstHuman?.id || rawPlayers[0]?.id || 'p1';
  }, [isOnline, currentUid, rawPlayers]);

  const players = useMemo<TablePlayer[]>(() => {
    if (isOnline) return rawPlayers;
    return rawPlayers.map((p) => ({
      ...p,
      isBot: p.id === myPhonePlayerId ? false : true,
    }));
  }, [isOnline, rawPlayers, myPhonePlayerId]);

  const viewerId = myPhonePlayerId;
  const viewerPlayer = useMemo(
    () => players.find((p) => p.id === viewerId) || players[0],
    [players, viewerId]
  );

  // Stato di gioco unificato (locale o sincronizzato da Firestore)
  const [localState, setLocalState] = useState<TombolaState>(() =>
    createInitialTombolaState(players)
  );

  // Sincronizza dinamicamente i giocatori CPU in modalità locale durante la fase BUYING (da 2 a 12 giocatori)
  const playerIdsKey = useMemo(() => players.map((p) => p.id).join(','), [players]);
  useEffect(() => {
    if (isOnline) return;
    setLocalState((curr) => {
      if (curr.phase !== 'BUYING') return curr;
      const activeIds = new Set(players.map((p) => p.id));
      const nextTokens = { ...curr.tokensByPlayer };
      let nextCards = curr.cards.filter((c) => activeIds.has(c.playerId));
      let nextReady = curr.readyPlayers.filter((id) => activeIds.has(id));
      let cursor = curr.nextSerialNumber || 1;
      const seed = curr.deckSeed || Math.floor(1 + Math.random() * 900_000_000);

      players.forEach((p) => {
        if (typeof nextTokens[p.id] !== 'number') {
          nextTokens[p.id] = curr.startingTokens;
        }
        if (p.isBot && !nextCards.some((c) => c.playerId === p.id)) {
          const affordable = Math.floor((nextTokens[p.id] ?? 0) / curr.cardCost);
          const botCount = Math.min(2, curr.maxCardsPerPlayer, affordable);
          for (let i = 0; i < botCount; i++) {
            const sn = allocateNextSerial(nextCards, cursor);
            if (sn === null) break;
            nextCards = [
              ...nextCards,
              createCardFromDeck(seed, sn, curr.roundNumber, p.id, p.name),
            ];
            cursor = (sn % MAX_DECK_SERIAL) + 1;
          }
          if (botCount > 0) {
            nextTokens[p.id] -= botCount * curr.cardCost;
            if (!nextReady.includes(p.id)) nextReady = [...nextReady, p.id];
          }
        }
      });

      const tabCost = curr.tabelloneOwnerId ? curr.cardCost * 2 : 0;
      const nextPot = nextCards.length * curr.cardCost + tabCost;

      return {
        ...curr,
        deckSeed: seed,
        nextSerialNumber: cursor,
        tokensByPlayer: nextTokens,
        cards: nextCards,
        readyPlayers: nextReady,
        potTokens: nextPot,
        prizes: buildPrizesForPot(nextPot),
      };
    });
  }, [isOnline, playerIdsKey, players]);

  const state: TombolaState = useMemo(() => {
    if (isOnline && isTombolaState(onlineRoom?.gameState as Record<string, unknown> | undefined)) {
      const remote = onlineRoom!.gameState as unknown as TombolaState;
      // Garantisce che nuovi giocatori entrati nella stanza vedano subito il saldo iniziale
      const mergedTokens = { ...remote.tokensByPlayer };
      players.forEach((p) => {
        if (typeof mergedTokens[p.id] !== 'number') {
          mergedTokens[p.id] = remote.startingTokens;
        }
      });
      return { ...remote, tokensByPlayer: mergedTokens };
    }
    return localState;
  }, [isOnline, onlineRoom?.gameState, localState, players]);

  // Inizializzazione prima apertura in stanza online (solo Host)
  useEffect(() => {
    if (!isOnline || !isHost || !onPushGameState || players.length === 0) return;
    const raw = onlineRoom?.gameState as Record<string, unknown> | undefined;
    if (!isTombolaState(raw)) {
      const fresh = createInitialTombolaState(players);
      void onPushGameState(fresh as unknown as Record<string, unknown>);
    }
  }, [isOnline, isHost, onlineRoom?.gameState, onPushGameState, players]);

  // UI locale (preferenze visive / modali / animazione estrazione)
  const [markerStyle, setMarkerStyle] = useState<MarkerStyle>('BEAN');
  const [autoDrawActive, setAutoDrawActive] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [inspectedNumber, setInspectedNumber] = useState<number | null>(null);
  const [showSmorfiaBook, setShowSmorfiaBook] = useState<boolean>(false);
  const [showDrawnHistoryModal, setShowDrawnHistoryModal] = useState<boolean>(false);
  const [smorfiaSearch, setSmorfiaSearch] = useState<string>('');
  const [smorfiaExpanded, setSmorfiaExpanded] = useState<boolean>(false);
  const [localErrorNotice, setLocalErrorNotice] = useState<string>('');

  // Animazione numero estratto (Panariello shake -> roulette numeri -> cippariello 3D pop-out)
  const [isDrawingAnim, setIsDrawingAnim] = useState<boolean>(false);
  const [rollingNumber, setRollingNumber] = useState<number | null>(null);
  const [revealKey, setRevealKey] = useState<number>(0);
  const lastAnimatedSeqRef = useRef<number>(state.drawSeq);
  const prevPendingCountRef = useRef<number>(0);

  // Animazione festosa (Coriandoli + Bagliore Dorato) alla rivendicazione di un premio
  const [activeCelebration, setActiveCelebration] = useState<LastPrizeClaim | null>(null);
  const [glowingPrizeTier, setGlowingPrizeTier] = useState<PrizeTier | null>(null);
  const lastCelebratedPrizeSeqRef = useRef<number>(state.lastPrizeClaim?.seq ?? 0);

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  // Scatena coriandoli + bagliore dorato su TUTTI i dispositivi appena qualcuno rivendica un premio
  useEffect(() => {
    const claim = state.lastPrizeClaim;
    if (!claim) {
      lastCelebratedPrizeSeqRef.current = 0;
      return;
    }
    if (claim.seq <= 0 || claim.seq === lastCelebratedPrizeSeqRef.current) return;
    lastCelebratedPrizeSeqRef.current = claim.seq;

    setActiveCelebration(claim);
    setGlowingPrizeTier(claim.tier);
    tabletopSound.playPrizeFanfare();

    const timer = window.setTimeout(() => {
      setActiveCelebration((curr) => (curr?.seq === claim.seq ? null : curr));
    }, 3400);

    const glowTimer = window.setTimeout(() => {
      setGlowingPrizeTier((curr) => (curr === claim.tier ? null : curr));
    }, 4000);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(glowTimer);
    };
  }, [state.lastPrizeClaim]);

  // Attiva effetto animato su TUTTI i dispositivi appena esce un nuovo numero
  useEffect(() => {
    if (state.drawSeq <= 0 || state.drawSeq === lastAnimatedSeqRef.current) return;
    lastAnimatedSeqRef.current = state.drawSeq;
    const finalNum = state.drawnNumbers[state.drawnNumbers.length - 1];
    if (!finalNum) return;

    setInspectedNumber(null);
    setIsDrawingAnim(true);
    tabletopSound.playPanarielloShake();

    let step = 0;
    const totalSteps = 7;
    const interval = window.setInterval(() => {
      step++;
      if (step < totalSteps) {
        setRollingNumber(1 + Math.floor(Math.random() * 90));
      } else {
        window.clearInterval(interval);
        setRollingNumber(null);
        setIsDrawingAnim(false);
        setRevealKey((k) => k + 1);
      }
    }, 70);

    return () => {
      window.clearInterval(interval);
    };
  }, [state.drawSeq, state.drawnNumbers]);

  // Dispatcher atomico (Firestore Transaction online, setLocalState in locale)
  const dispatchState = useCallback(
    async (
      mutator: (curr: TombolaState) => {
        next: TombolaState;
        onCommitted?: () => void;
      } | null
    ) => {
      setLocalErrorNotice('');
      if (isOnline && onMutateGameState) {
        let postCallback: (() => void) | undefined;
        await onMutateGameState((raw) => {
          const base: TombolaState = isTombolaState(raw)
            ? {
                ...raw,
                tokensByPlayer: {
                  ...Object.fromEntries(players.map((p) => [p.id, raw.startingTokens])),
                  ...raw.tokensByPlayer,
                },
              }
            : createInitialTombolaState(players);
          const result = mutator(base);
          if (!result) return null;
          postCallback = result.onCommitted;
          return result.next as unknown as Record<string, unknown>;
        });
        if (postCallback) postCallback();
      } else {
        let postCallback: (() => void) | undefined;
        setLocalState((prev) => {
          const result = mutator(prev);
          if (!result) return prev;
          postCallback = result.onCommitted;
          return result.next;
        });
        if (postCallback) postCallback();
      }
    },
    [isOnline, onMutateGameState, players]
  );

  const drawnSet = useMemo(() => new Set(state.drawnNumbers), [state.drawnNumbers]);
  const tabelloneMarkedSet = useMemo(() => new Set(state.tabelloneMarked), [state.tabelloneMarked]);
  const lastDrawn =
    state.drawnNumbers.length > 0 ? state.drawnNumbers[state.drawnNumbers.length - 1] : null;

  const pendingParticipants = useMemo(
    () => computePendingParticipants(state, players),
    [state, players]
  );

  // Suono di sblocco quando l'ultimo giocatore chiude la casella
  useEffect(() => {
    if (
      state.phase === 'PLAYING' &&
      !state.autoBeanMode &&
      prevPendingCountRef.current > 0 &&
      pendingParticipants.length === 0 &&
      state.drawnNumbers.length > 0
    ) {
      tabletopSound.playUnlockChime();
    }
    prevPendingCountRef.current = pendingParticipants.length;
  }, [pendingParticipants.length, state.phase, state.autoBeanMode, state.drawnNumbers.length]);

  // In modalità locale, gli Automa CPU chiudono automaticamente le proprie caselle dopo 650ms
  useEffect(() => {
    if (isOnline || state.phase !== 'PLAYING' || state.autoBeanMode) return;
    const pendingBotIds = pendingParticipants.filter((p) => p.isBot).map((p) => p.playerId);
    if (pendingBotIds.length === 0) return;

    const timer = window.setTimeout(() => {
      void dispatchState((curr) => {
        if (curr.phase !== 'PLAYING') return null;
        const currDrawn = new Set(curr.drawnNumbers);
        const botSet = new Set(pendingBotIds);
        let changed = false;
        const updatedCards = curr.cards.map((card) => {
          if (!botSet.has(card.playerId)) return card;
          const markedSet = new Set(card.marked);
          let cardChanged = false;
          for (const n of getCardNumbers(card)) {
            if (currDrawn.has(n) && !markedSet.has(n)) {
              markedSet.add(n);
              cardChanged = true;
              changed = true;
            }
          }
          return cardChanged ? { ...card, marked: Array.from(markedSet) } : card;
        });

        if (!changed) return null;
        return {
          next: { ...curr, cards: updatedCards },
        };
      });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isOnline, state.phase, state.autoBeanMode, pendingParticipants, dispatchState]);

  // In modalità locale, gli Automa CPU rivendicano un premio solo dopo che le caselle sono chiuse;
  // se anche il giocatore umano ha un premio pronto, lascia priorità all'umano (attesa 4s).
  const myClaimablePrize = useMemo(
    () => findClaimablePrizeForPlayer(state, viewerId),
    [state, viewerId]
  );

  useEffect(() => {
    if (isOnline || state.phase !== 'PLAYING') return;
    if (!state.autoBeanMode && pendingParticipants.length > 0) return;
    const claimingBot = players.find(
      (p) => p.isBot && findClaimablePrizeForPlayer(state, p.id) !== null
    );
    if (!claimingBot) return;

    const delayMs = myClaimablePrize ? 4000 : 1100;
    const timer = window.setTimeout(() => {
      void dispatchState((curr) => {
        const res = applyPrizeClaim(curr, claimingBot.id, claimingBot.name);
        if (!res) return null;
        return {
          next: res.nextState,
          onCommitted: () => {
            if (res.tombolaWinnerId) {
              setAutoDrawActive(false);
              onRecordWin(res.tombolaWinnerId);
            }
          },
        };
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isOnline, state, players, pendingParticipants.length, myClaimablePrize, dispatchState, onRecordWin]);

  const handleClaimPrize = () => {
    if (!myClaimablePrize || state.phase !== 'PLAYING') return;
    const actorName = viewerPlayer?.name || 'Giocatore';

    void dispatchState((curr) => {
      const res = applyPrizeClaim(curr, viewerId, actorName);
      if (!res) return null;
      return {
        next: res.nextState,
        onCommitted: () => {
          if (res.tombolaWinnerId) {
            setAutoDrawActive(false);
            onRecordWin(res.tombolaWinnerId);
          }
        },
      };
    });
  };

  // Chi ha il diritto di estrarre dal Panariello?
  // Se un giocatore ha preso il Tabellone, SOLO lui estrae; altrimenti estrae l'organizzatore (Host)
  const tabelloneOwner = useMemo(
    () => (state.tabelloneOwnerId ? players.find((p) => p.id === state.tabelloneOwnerId) || null : null),
    [state.tabelloneOwnerId, players]
  );
  const isViewerTabelloneOwner = Boolean(state.tabelloneOwnerId && state.tabelloneOwnerId === viewerId);
  const canViewerDraw = state.tabelloneOwnerId
    ? isViewerTabelloneOwner
    : isHost;

  // Controllo automatico su tutti i giocatori: se qualcuno ha un premio pronto (Ambo, Terna, ecc.) blocca l'estrazione!
  const pendingPrizeClaimants = useMemo(
    () => findAllPendingPrizeClaims(state, players),
    [state, players]
  );

  const isExtractionLockedByPending =
    state.phase === 'PLAYING' && !state.autoBeanMode && pendingParticipants.length > 0;

  const isExtractionLockedByPrize =
    state.phase === 'PLAYING' && pendingPrizeClaimants.length > 0;

  const isExtractionLocked = isExtractionLockedByPending || isExtractionLockedByPrize;
  const pendingPrizeTier = pendingPrizeClaimants[0]?.prize.tier ?? null;

  // Cartelle STRETTAMENTE personali del giocatore corrente (nessuno vede le cartelle altrui)
  const myCards = useMemo(
    () => state.cards.filter((c) => c.playerId === viewerId),
    [state.cards, viewerId]
  );

  const myTokens = state.tokensByPlayer[viewerId] ?? state.startingTokens;
  const tabelloneCost = state.cardCost * 2;
  const isMyReady = state.readyPlayers.includes(viewerId);

  // Calcola se il giocatore corrente ha caselle ancora da chiudere
  const myPending = useMemo(
    () => pendingParticipants.find((p) => p.playerId === viewerId) || null,
    [pendingParticipants, viewerId]
  );

  const viewerHasLastDrawnOpen = useMemo(() => {
    if (!lastDrawn || state.phase !== 'PLAYING') return false;
    const onMyCard = myCards.some(
      (c) => getCardNumbers(c).includes(lastDrawn) && !c.marked.includes(lastDrawn)
    );
    const onMyTabellone = isViewerTabelloneOwner && !tabelloneMarkedSet.has(lastDrawn);
    return onMyCard || onMyTabellone;
  }, [lastDrawn, state.phase, myCards, isViewerTabelloneOwner, tabelloneMarkedSet]);

  const viewerHasLastDrawnClosed = useMemo(() => {
    if (!lastDrawn || state.phase !== 'PLAYING') return false;
    const onMyCard = myCards.some(
      (c) => getCardNumbers(c).includes(lastDrawn) && c.marked.includes(lastDrawn)
    );
    const onMyTabellone = isViewerTabelloneOwner && tabelloneMarkedSet.has(lastDrawn);
    return !viewerHasLastDrawnOpen && (onMyCard || onMyTabellone);
  }, [lastDrawn, state.phase, myCards, isViewerTabelloneOwner, tabelloneMarkedSet, viewerHasLastDrawnOpen]);

  // --- AZIONI FASE ACQUISTO (BUYING) ---

  const handleUpdateRoomConfig = (updates: {
    startingTokens?: number;
    cardCost?: number;
    maxCardsPerPlayer?: number;
  }) => {
    if (!isHost || state.phase !== 'BUYING') return;
    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;

      const nextStarting = updates.startingTokens ?? curr.startingTokens;
      const nextCardCost = updates.cardCost ?? curr.cardCost;
      const nextMaxCards = updates.maxCardsPerPlayer ?? curr.maxCardsPerPlayer;

      // Se cambia costo cartella o gettoni iniziali (Turno 1), rimborsiamo gli acquisti provvisori del turno corrente
      const shouldRefundDraft =
        (updates.cardCost !== undefined && updates.cardCost !== curr.cardCost) ||
        (updates.startingTokens !== undefined &&
          updates.startingTokens !== curr.startingTokens &&
          curr.roundNumber === 1);

      const nextTokens = { ...curr.tokensByPlayer };
      let nextCards = [...curr.cards];
      let nextTabelloneOwner = curr.tabelloneOwnerId;
      let nextPot = curr.potTokens;
      let nextReady = [...curr.readyPlayers];

      let nextDeckSeed = curr.deckSeed || Math.floor(1 + Math.random() * 900_000_000);
      let nextSerial = curr.nextSerialNumber || 1;

      if (shouldRefundDraft) {
        if (updates.startingTokens !== undefined && curr.roundNumber === 1) {
          players.forEach((p) => {
            nextTokens[p.id] = nextStarting;
          });
        } else {
          // Rimborsa le cartelle e l'eventuale tabellone al vecchio prezzo
          curr.cards.forEach((c) => {
            nextTokens[c.playerId] = (nextTokens[c.playerId] ?? nextStarting) + curr.cardCost;
          });
          if (curr.tabelloneOwnerId) {
            nextTokens[curr.tabelloneOwnerId] =
              (nextTokens[curr.tabelloneOwnerId] ?? nextStarting) + curr.cardCost * 2;
          }
        }
        nextCards = [];
        nextTabelloneOwner = null;
        nextPot = 0;
        nextReady = [];
        nextDeckSeed = Math.floor(1 + Math.random() * 900_000_000);
        nextSerial = 1;

        // Ricompra automaticamente per i bot locali al nuovo prezzo
        players.forEach((p) => {
          if (!p.isBot) return;
          const affordable = Math.floor((nextTokens[p.id] ?? 0) / nextCardCost);
          const botCount = Math.min(2, nextMaxCards, affordable);
          for (let i = 0; i < botCount; i++) {
            const sn = allocateNextSerial(nextCards, nextSerial);
            if (sn === null) break;
            nextCards.push(createCardFromDeck(nextDeckSeed, sn, curr.roundNumber, p.id, p.name));
            nextSerial = (sn % MAX_DECK_SERIAL) + 1;
          }
          if (botCount > 0) {
            nextTokens[p.id] -= botCount * nextCardCost;
            nextPot += botCount * nextCardCost;
            nextReady.push(p.id);
          }
        });
      } else if (updates.maxCardsPerPlayer !== undefined && nextMaxCards < curr.maxCardsPerPlayer) {
        // Rimuove e rimborsa eventuali cartelle eccedenti il nuovo massimo
        const countsByPlayer: Record<string, number> = {};
        const kept: FirestoreCardRecord[] = [];
        for (const c of curr.cards) {
          const count = countsByPlayer[c.playerId] || 0;
          if (count < nextMaxCards) {
            kept.push(c);
            countsByPlayer[c.playerId] = count + 1;
          } else {
            nextTokens[c.playerId] = (nextTokens[c.playerId] ?? nextStarting) + curr.cardCost;
            nextPot = Math.max(0, nextPot - curr.cardCost);
          }
        }
        nextCards = kept;
      }

      return {
        next: {
          ...curr,
          startingTokens: nextStarting,
          cardCost: nextCardCost,
          maxCardsPerPlayer: nextMaxCards,
          deckSeed: nextDeckSeed,
          nextSerialNumber: nextSerial,
          tokensByPlayer: nextTokens,
          cards: nextCards,
          tabelloneOwnerId: nextTabelloneOwner,
          potTokens: nextPot,
          prizes: buildPrizesForPot(nextPot),
          readyPlayers: nextReady,
          announcement: `Regole aggiornate: ${nextCardCost} gettoni a cartella · max ${nextMaxCards} cartelle per giocatore.`,
        },
      };
    });
  };

  const handleBuyCards = (quantity: number = 1) => {
    if (state.phase !== 'BUYING' || quantity < 1) return;
    if (myCards.length + quantity > state.maxCardsPerPlayer) {
      setLocalErrorNotice(`Puoi possedere al massimo ${state.maxCardsPerPlayer} cartelle in questo turno.`);
      return;
    }
    const totalCost = state.cardCost * quantity;
    if (myTokens < totalCost) {
      setLocalErrorNotice(
        `Servono ${totalCost} gettoni per acquistare ${quantity === 1 ? "un'altra cartella" : `${quantity} cartelle`}.`
      );
      return;
    }

    const actorName = viewerPlayer?.name || 'Giocatore';
    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;
      const existingMyCards = curr.cards.filter((c) => c.playerId === viewerId);
      const balance = curr.tokensByPlayer[viewerId] ?? curr.startingTokens;
      const cost = curr.cardCost * quantity;
      if (existingMyCards.length + quantity > curr.maxCardsPerPlayer || balance < cost) {
        return null;
      }

      const seed = curr.deckSeed || Math.floor(1 + Math.random() * 900_000_000);
      let cursor = curr.nextSerialNumber || 1;
      const added: FirestoreCardRecord[] = [];
      const workingCards = [...curr.cards];

      // Se si acquista una Serie completa da 6, allineiamo l'inizio alla prima serie completamente libera
      if (quantity === 6) {
        const usedSet = new Set(workingCards.map((c) => c.serialNumber));
        for (let s = 1; s <= 16; s++) {
          const startSn = (s - 1) * 6 + 1;
          const allFree = [0, 1, 2, 3, 4, 5].every((off) => !usedSet.has(startSn + off));
          if (allFree) {
            cursor = startSn;
            break;
          }
        }
      }

      for (let i = 0; i < quantity; i++) {
        const sn = allocateNextSerial(workingCards, cursor);
        if (sn === null) return null;
        const card = createCardFromDeck(seed, sn, curr.roundNumber, viewerId, actorName);
        workingCards.push(card);
        added.push(card);
        cursor = (sn % MAX_DECK_SERIAL) + 1;
      }

      const nextPot = curr.potTokens + cost;
      const nextTokens = {
        ...curr.tokensByPlayer,
        [viewerId]: balance - cost,
      };
      const firstSn = formatCardSerial(added[0].serialNumber);
      const lastSn = formatCardSerial(added[added.length - 1].serialNumber);
      const msg =
        quantity === 1
          ? `${actorName} ha acquistato la cartella ${firstSn} · Serie ${added[0].seriesNumber} (-${cost} gettoni).`
          : `${actorName} ha acquistato ${quantity} cartelle (${firstSn}–${lastSn}, -${cost} gettoni).`;

      return {
        next: {
          ...curr,
          deckSeed: seed,
          nextSerialNumber: cursor,
          cards: workingCards,
          tokensByPlayer: nextTokens,
          potTokens: nextPot,
          prizes: buildPrizesForPot(nextPot),
          readyPlayers: curr.readyPlayers.filter((id) => id !== viewerId),
          announcement: msg,
        },
        onCommitted: () => tabletopSound.playCoinClink(),
      };
    });
  };

  const handleRemoveCard = () => {
    if (state.phase !== 'BUYING' || myCards.length === 0) return;
    const actorName = viewerPlayer?.name || 'Giocatore';

    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;
      const lastIdx = [...curr.cards].reverse().findIndex((c) => c.playerId === viewerId);
      if (lastIdx === -1) return null;
      const realIdx = curr.cards.length - 1 - lastIdx;
      const nextCards = curr.cards.filter((_, idx) => idx !== realIdx);
      const balance = curr.tokensByPlayer[viewerId] ?? curr.startingTokens;
      const nextPot = Math.max(0, curr.potTokens - curr.cardCost);
      const stillHasCards = nextCards.some((c) => c.playerId === viewerId);
      const stillActive = stillHasCards || curr.tabelloneOwnerId === viewerId;

      return {
        next: {
          ...curr,
          cards: nextCards,
          tokensByPlayer: {
            ...curr.tokensByPlayer,
            [viewerId]: balance + curr.cardCost,
          },
          potTokens: nextPot,
          prizes: buildPrizesForPot(nextPot),
          readyPlayers: stillActive
            ? curr.readyPlayers
            : curr.readyPlayers.filter((id) => id !== viewerId),
          announcement: `${actorName} ha restituito una cartella (+${curr.cardCost} gettoni).`,
        },
        onCommitted: () => tabletopSound.playTokenPlace(),
      };
    });
  };

  const handleToggleTabelloneClaim = () => {
    if (state.phase !== 'BUYING') return;
    const actorName = viewerPlayer?.name || 'Giocatore';

    if (state.tabelloneOwnerId && state.tabelloneOwnerId !== viewerId) {
      setLocalErrorNotice(
        `Il Tabellone è già gestito da ${tabelloneOwner?.name || 'un altro giocatore'}.`
      );
      return;
    }

    if (!isViewerTabelloneOwner && myTokens < tabelloneCost) {
      setLocalErrorNotice(
        `Servono ${tabelloneCost} gettoni (2× costo cartella) per prendere il Tabellone.`
      );
      return;
    }

    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;
      const cost = curr.cardCost * 2;
      const balance = curr.tokensByPlayer[viewerId] ?? curr.startingTokens;

      if (curr.tabelloneOwnerId === viewerId) {
        const nextPot = Math.max(0, curr.potTokens - cost);
        const stillHasCards = curr.cards.some((c) => c.playerId === viewerId);
        return {
          next: {
            ...curr,
            tabelloneOwnerId: null,
            tokensByPlayer: {
              ...curr.tokensByPlayer,
              [viewerId]: balance + cost,
            },
            potTokens: nextPot,
            prizes: buildPrizesForPot(nextPot),
            readyPlayers: stillHasCards
              ? curr.readyPlayers
              : curr.readyPlayers.filter((id) => id !== viewerId),
            announcement: `${actorName} ha rilasciato il Tabellone (+${cost} gettoni).`,
          },
          onCommitted: () => tabletopSound.playTokenPlace(),
        };
      }

      if (curr.tabelloneOwnerId !== null || balance < cost) return null;
      const nextPot = curr.potTokens + cost;

      return {
        next: {
          ...curr,
          tabelloneOwnerId: viewerId,
          tokensByPlayer: {
            ...curr.tokensByPlayer,
            [viewerId]: balance - cost,
          },
          potTokens: nextPot,
          prizes: buildPrizesForPot(nextPot),
          announcement: `${actorName} gestirà il Tabellone (6 cartelle madre · -${cost} gettoni)!`,
        },
        onCommitted: () => tabletopSound.playCoinClink(),
      };
    });
  };

  const handleToggleReady = () => {
    if (state.phase !== 'BUYING') return;
    if (myCards.length === 0 && !isViewerTabelloneOwner) {
      setLocalErrorNotice('Acquista almeno una cartella oppure prendi il Tabellone per partecipare.');
      return;
    }
    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;
      const already = curr.readyPlayers.includes(viewerId);
      const nextReady = already
        ? curr.readyPlayers.filter((id) => id !== viewerId)
        : [...curr.readyPlayers, viewerId];
      return {
        next: {
          ...curr,
          readyPlayers: nextReady,
        },
        onCommitted: () => tabletopSound.playTokenPlace(),
      };
    });
  };

  const handleRefillBrokePlayers = () => {
    if (!isHost || state.phase !== 'BUYING') return;
    void dispatchState((curr) => {
      const nextTokens = { ...curr.tokensByPlayer };
      let refilled = 0;
      players.forEach((p) => {
        const bal = nextTokens[p.id] ?? curr.startingTokens;
        if (bal < curr.cardCost) {
          nextTokens[p.id] = bal + 50;
          refilled++;
        }
      });
      if (refilled === 0) return null;
      return {
        next: {
          ...curr,
          tokensByPlayer: nextTokens,
          announcement: `Ricaricati +50 gettoni a ${refilled} ${refilled === 1 ? 'giocatore' : 'giocatori'} a secco.`,
        },
        onCommitted: () => tabletopSound.playCoinClink(),
      };
    });
  };

  const handleStartRound = () => {
    if (!isHost || state.phase !== 'BUYING') return;
    if (state.cards.length === 0 && !state.tabelloneOwnerId) {
      setLocalErrorNotice('Almeno un giocatore deve acquistare una cartella o prendere il Tabellone.');
      return;
    }

    void dispatchState((curr) => {
      if (curr.phase !== 'BUYING') return null;
      if (curr.cards.length === 0 && !curr.tabelloneOwnerId) return null;
      const callerName = curr.tabelloneOwnerId
        ? players.find((p) => p.id === curr.tabelloneOwnerId)?.name || 'Il Tabelloniere'
        : 'Il Banco';

      return {
        next: {
          ...curr,
          phase: 'PLAYING',
          drawnNumbers: [],
          tabelloneMarked: [],
          drawSeq: 0,
          prizes: buildPrizesForPot(curr.potTokens),
          announcement: `Turno #${curr.roundNumber} avviato! ${callerName} può estrarre il primo numero dal panariello.`,
        },
        onCommitted: () => {
          tabletopSound.playBellChime();
          setAutoDrawActive(false);
        },
      };
    });
  };

  // --- AZIONI FASE GIOCO (PLAYING) ---

  const drawNextNumber = useCallback(() => {
    if (state.phase !== 'PLAYING' || state.drawnNumbers.length >= 90) return;
    if (!canViewerDraw) return;
    if (isExtractionLockedByPrize) {
      setLocalErrorNotice(
        `Estrazione bloccata: qualcuno ha completato ${pendingPrizeTier || 'un premio'} e deve prima rivendicarlo!`
      );
      return;
    }
    if (isExtractionLockedByPending) {
      setLocalErrorNotice(
        'Attendi che tutti i giocatori abbiano chiuso le proprie caselle prima della prossima estrazione.'
      );
      return;
    }

    void dispatchState((curr) => {
      if (curr.phase !== 'PLAYING' || curr.drawnNumbers.length >= 90) return null;
      // Verifica atomica lato stato: blocca se qualcuno ha un premio da rivendicare o caselle aperte
      const currPendingPrizes = findAllPendingPrizeClaims(curr, players);
      if (currPendingPrizes.length > 0) {
        return null;
      }
      const currPending = computePendingParticipants(curr, players);
      if (!curr.autoBeanMode && currPending.length > 0) {
        return null;
      }

      const currDrawnSet = new Set(curr.drawnNumbers);
      const remaining: number[] = [];
      for (let n = 1; n <= 90; n++) {
        if (!currDrawnSet.has(n)) remaining.push(n);
      }
      if (remaining.length === 0) return null;

      const picked = remaining[Math.floor(Math.random() * remaining.length)];
      const nextDrawn = [...curr.drawnNumbers, picked];

      let nextCards = curr.cards;
      let nextTabMarked = curr.tabelloneMarked;

      if (curr.autoBeanMode) {
        nextCards = curr.cards.map((card) => {
          if (!getCardNumbers(card).includes(picked) || card.marked.includes(picked)) {
            return card;
          }
          return { ...card, marked: [...card.marked, picked] };
        });
        if (curr.tabelloneOwnerId && !curr.tabelloneMarked.includes(picked)) {
          nextTabMarked = [...curr.tabelloneMarked, picked];
        }
      }

      const entry = SMORFIA_NAPOLETANA[picked];
      const baseMsg = `Estratto il ${picked}: ${entry.napoletano} (${entry.italiano})`;

      return {
        next: {
          ...curr,
          drawnNumbers: nextDrawn,
          cards: nextCards,
          tabelloneMarked: nextTabMarked,
          drawSeq: curr.drawSeq + 1,
          announcement: baseMsg,
        },
      };
    });
  }, [
    state.phase,
    state.drawnNumbers.length,
    canViewerDraw,
    isExtractionLockedByPrize,
    pendingPrizeTier,
    isExtractionLockedByPending,
    dispatchState,
    players,
  ]);

  // Croupier automatico: si mette in pausa automaticamente se qualcuno ha caselle aperte,
  // se qualcuno ha un premio pronto da rivendicare, o durante la celebrazione di un premio!
  useEffect(() => {
    if (!autoDrawActive || state.phase !== 'PLAYING' || !canViewerDraw) return;
    if (isExtractionLocked || isDrawingAnim || activeCelebration !== null) return;

    const timer = window.setTimeout(() => {
      drawNextNumber();
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [
    autoDrawActive,
    state.phase,
    canViewerDraw,
    isExtractionLocked,
    isDrawingAnim,
    activeCelebration,
    drawNextNumber,
  ]);

  const handleManualCardCellClick = (cardId: string, num: number) => {
    if (state.phase !== 'PLAYING') return;
    const card = state.cards.find((c) => c.id === cardId);
    if (!card || card.playerId !== viewerId) return;

    if (!drawnSet.has(num)) {
      setLocalErrorNotice(
        `Il numero ${num} (${SMORFIA_NAPOLETANA[num].napoletano}) non è ancora stato estratto!`
      );
      return;
    }

    if (card.marked.includes(num)) return;

    tabletopSound.playTokenPlace();
    void dispatchState((curr) => {
      if (curr.phase !== 'PLAYING') return null;
      if (!curr.drawnNumbers.includes(num)) return null;

      let changed = false;
      const updatedCards = curr.cards.map((c) => {
        if (c.id !== cardId || c.playerId !== viewerId) return c;
        if (c.marked.includes(num)) return c;
        changed = true;
        return { ...c, marked: [...c.marked, num] };
      });
      if (!changed) return null;

      const actorName = viewerPlayer?.name || card.playerName;
      return {
        next: {
          ...curr,
          cards: updatedCards,
          announcement: `${actorName} ha chiuso il ${num} (${SMORFIA_NAPOLETANA[num].napoletano}).`,
        },
      };
    });
  };

  const handleTabelloneCellClick = (num: number) => {
    // Se il giocatore è il Tabelloniere e il numero è uscito ma non ancora chiuso sul Tabellone -> lo chiude!
    if (
      state.phase === 'PLAYING' &&
      isViewerTabelloneOwner &&
      drawnSet.has(num) &&
      !tabelloneMarkedSet.has(num)
    ) {
      tabletopSound.playTokenPlace();
      void dispatchState((curr) => {
        if (curr.phase !== 'PLAYING' || curr.tabelloneOwnerId !== viewerId) return null;
        if (!curr.drawnNumbers.includes(num) || curr.tabelloneMarked.includes(num)) return null;

        const nextMarked = [...curr.tabelloneMarked, num];
        const actorName = viewerPlayer?.name || 'Tabelloniere';

        return {
          next: {
            ...curr,
            tabelloneMarked: nextMarked,
            announcement: `${actorName} ha incastonato il ${num} sul Tabellone.`,
          },
        };
      });
      return;
    }

    // Altrimenti consulta la voce della Smorfia per quel numero
    setInspectedNumber(num);
  };

  const handleToggleAutoBeanMode = (auto: boolean) => {
    if (!isHost) return;
    void dispatchState((curr) => {
      if (curr.autoBeanMode === auto) return null;
      let nextCards = curr.cards;
      let nextTabMarked = curr.tabelloneMarked;

      if (auto && curr.phase === 'PLAYING') {
        const currDrawn = new Set(curr.drawnNumbers);
        nextCards = curr.cards.map((c) => {
          const markedSet = new Set(c.marked);
          getCardNumbers(c).forEach((n) => {
            if (currDrawn.has(n)) markedSet.add(n);
          });
          return { ...c, marked: Array.from(markedSet) };
        });
        if (curr.tabelloneOwnerId) {
          nextTabMarked = Array.from(new Set([...curr.tabelloneMarked, ...curr.drawnNumbers]));
        }
      }

      return {
        next: {
          ...curr,
          autoBeanMode: auto,
          cards: nextCards,
          tabelloneMarked: nextTabMarked,
          announcement: auto
            ? 'Completamento automatico attivato.'
            : 'Completamento manuale attivo: ogni giocatore chiude le proprie caselle.',
        },
      };
    });
  };

  const handleNextRoundKeepTokens = () => {
    if (!isHost) return;
    setAutoDrawActive(false);
    setInspectedNumber(null);
    void dispatchState((curr) => {
      const next = createInitialTombolaState(players, {
        roundNumber: curr.roundNumber + 1,
        startingTokens: curr.startingTokens,
        cardCost: curr.cardCost,
        maxCardsPerPlayer: curr.maxCardsPerPlayer,
        autoBeanMode: curr.autoBeanMode,
        existingTokens: curr.tokensByPlayer,
      });
      return {
        next,
        onCommitted: () => tabletopSound.playBellChime(),
      };
    });
  };

  const handleResetEntireSession = () => {
    if (!isHost) return;
    setAutoDrawActive(false);
    setInspectedNumber(null);
    void dispatchState((curr) => ({
      next: createInitialTombolaState(players, {
        roundNumber: 1,
        startingTokens: curr.startingTokens,
        cardCost: curr.cardCost,
        maxCardsPerPlayer: curr.maxCardsPerPlayer,
        autoBeanMode: false,
      }),
      onCommitted: () => tabletopSound.playTokenPlace(),
    }));
  };

  const toggleMute = () => {
    const next = tabletopSound.toggleMute();
    setMuted(next);
  };

  const displayedSmorfiaNum = rollingNumber ?? inspectedNumber ?? lastDrawn;
  const activeSmorfia =
    !isDrawingAnim && displayedSmorfiaNum ? SMORFIA_NAPOLETANA[displayedSmorfiaNum] : null;

  useEffect(() => {
    setSmorfiaExpanded(false);
  }, [displayedSmorfiaNum]);

  const filteredSmorfiaList = useMemo(() => {
    const q = smorfiaSearch.trim().toLowerCase();
    const all = Object.values(SMORFIA_NAPOLETANA);
    if (!q) return all;
    return all.filter(
      (e) =>
        String(e.number) === q ||
        e.napoletano.toLowerCase().includes(q) ||
        e.italiano.toLowerCase().includes(q) ||
        e.significato.toLowerCase().includes(q)
    );
  }, [smorfiaSearch]);

  const anyPlayerBroke = useMemo(
    () => players.some((p) => (state.tokensByPlayer[p.id] ?? state.startingTokens) < state.cardCost),
    [players, state.tokensByPlayer, state.startingTokens, state.cardCost]
  );

  // Conta cartelle e raccoglie i numeri di serie per giocatore (mai i 15 numeri interni!)
  const serialsByPlayer = useMemo(() => {
    const map: Record<string, number[]> = {};
    state.cards.forEach((c) => {
      if (!map[c.playerId]) map[c.playerId] = [];
      if (typeof c.serialNumber === 'number') {
        map[c.playerId].push(c.serialNumber);
      }
    });
    return map;
  }, [state.cards]);

  // Mostra il Tabellone interattivo completo al Tabelloniere (o all'Host se il Tabellone è libero/neutrale)
  const showInteractiveTabellone =
    isViewerTabelloneOwner || (!state.tabelloneOwnerId && isHost);

  return (
    <div className="max-w-[1360px] mx-auto px-2 sm:px-6 py-2 sm:py-6 space-y-2.5 sm:space-y-6">
      {/* Top Game HUD */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-4 pb-2.5 sm:pb-4 border-b border-stone-800">
        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              onClick={onBackToLobby}
              className="flex items-center justify-center gap-2 px-2.5 sm:px-3.5 min-h-[38px] sm:min-h-[40px] rounded-lg bg-stone-800/90 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Torna al Salotto"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Torna al Salotto</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-base sm:text-2xl font-display font-bold text-stone-100 truncate">
                  Tombola <span className="hidden sm:inline">Napoletana </span>· #{state.roundNumber}
                </h1>
                {isOnline && (
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono-num text-emerald-400 shrink-0">
                    <Wifi className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Live </span>{onlineRoom?.roomId}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-stone-400 truncate">
                <span className="font-mono-num text-amber-300 font-semibold">
                  {myTokens} gettoni
                </span>
                <span className="mx-1.5" aria-hidden="true">&middot;</span>
                <span className="font-mono-num">{state.cardCost}/cart.</span>
                {state.phase === 'PLAYING' ? (
                  <>
                    <span className="mx-1.5" aria-hidden="true">&middot;</span>
                    <span className="font-mono-num">{state.drawnNumbers.length}/90</span>
                  </>
                ) : (
                  <>
                    <span className="mx-1.5" aria-hidden="true">&middot;</span>
                    <span>{players.length} gioc.</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            onClick={toggleMute}
            className="sm:hidden w-9 h-9 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
            aria-label={muted ? 'Attiva suoni del tavolo' : 'Disattiva suoni del tavolo'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap">
          <button
            onClick={() => setShowSmorfiaBook(true)}
            className="flex items-center gap-1.5 px-3 min-h-[36px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-amber-950/50 border border-amber-600/50 hover:border-amber-400 text-xs font-medium text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Smorfia</span>
          </button>

          {state.phase !== 'BUYING' && !showInteractiveTabellone && (
            <button
              onClick={() => setShowDrawnHistoryModal(true)}
              className="flex items-center gap-1.5 px-3 min-h-[36px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-500/60 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-amber-400" />
              <span>Usciti ({state.drawnNumbers.length})</span>
            </button>
          )}

          {/* Segnaposto: Fagioli o Gettoni Rossi */}
          <div className="flex items-center p-0.5 sm:p-1 bg-stone-900 rounded-lg border border-stone-800 shrink-0">
            <button
              onClick={() => setMarkerStyle('BEAN')}
              className={`px-2.5 py-1 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                markerStyle === 'BEAN'
                  ? 'bg-amber-700 text-amber-50 font-semibold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Fagioli
            </button>
            <button
              onClick={() => setMarkerStyle('CHIP')}
              className={`px-2.5 py-1 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                markerStyle === 'CHIP'
                  ? 'bg-red-700 text-red-50 font-semibold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Gettoni
            </button>
          </div>

          {isHost && (
            <div className="flex items-center p-0.5 sm:p-1 bg-stone-900 rounded-lg border border-stone-800 shrink-0">
              <button
                onClick={() => handleToggleAutoBeanMode(false)}
                className={`px-2.5 py-1 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !state.autoBeanMode
                    ? 'bg-amber-500 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Manuale
              </button>
              <button
                onClick={() => handleToggleAutoBeanMode(true)}
                className={`px-2.5 py-1 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  state.autoBeanMode
                    ? 'bg-amber-500 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Auto
              </button>
            </div>
          )}

          <button
            onClick={toggleMute}
            className="hidden sm:flex p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni del tavolo' : 'Disattiva suoni del tavolo'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && state.phase !== 'BUYING' && (
            <button
              onClick={handleNextRoundKeepTokens}
              className="flex items-center gap-1.5 px-3 min-h-[36px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-amber-500/60 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuovo Turno</span>
            </button>
          )}
        </div>
      </div>

      {/* Identità di questo Telefono (Regola 1 Singolo Giocatore per Telefono) */}
      {viewerPlayer && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:py-2.5 rounded-xl bg-[#16201a] border border-stone-800 text-[11px] sm:text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2 text-stone-300">
            <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              <strong className="text-amber-300">{viewerPlayer.name}</strong> (Tu) · Solo tue cartelle
            </span>
          </div>
          <span className="font-mono-num text-[10px] sm:text-[11px] text-stone-400">
            {isOnline ? '1 Tel = 1 Giocatore' : '1 Umano vs CPU'}
          </span>
        </div>
      )}

      {localErrorNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-red-950/50 border border-red-500/50 text-xs text-red-100">
          <span>{localErrorNotice}</span>
          <button
            onClick={() => setLocalErrorNotice('')}
            className="text-red-200 hover:text-white cursor-pointer"
            aria-label="Chiudi avviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================================
          FASE 1: ACQUISTO CARTELLE & SCELTA TABELLONIERE (BUYING)
         ======================================================================== */}
      {state.phase === 'BUYING' && (
        <div className="space-y-4 sm:space-y-6">
          {/* Configurazione stanza (Host / Organizzatore) — Collassabile su mobile */}
          {isHost && (
            <MobileCollapsible
              title={`Regole del Turno #${state.roundNumber}`}
              summary={`Costo ${state.cardCost} · Max ${state.maxCardsPerPlayer} cartelle${
                state.roundNumber === 1 ? ` · ${state.startingTokens} gettoni` : ''
              }`}
              icon={<SlidersHorizontal className="w-4 h-4 text-amber-400" />}
              defaultOpen={false}
              alwaysOpenOn="lg"
              className="rounded-xl bg-[#16201a] border border-stone-800"
              bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-stone-800/70 lg:border-t-0 lg:pt-0">
                <p className="hidden lg:block text-xs text-stone-400">
                  Imposta il prezzo delle cartelle e il massimo acquistabile da ciascun giocatore.
                </p>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  {state.roundNumber === 1 && (
                    <div className="space-y-1">
                      <span className="block text-[11px] text-stone-400">Gettoni iniziali</span>
                      <div className="flex items-center p-1 bg-stone-950 rounded-lg border border-stone-800">
                        {[50, 100, 150, 200].map((amt) => (
                          <button
                            key={amt}
                            onClick={() => handleUpdateRoomConfig({ startingTokens: amt })}
                            className={`px-2.5 py-1.5 sm:py-1 text-xs font-mono-num rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              state.startingTokens === amt
                                ? 'bg-amber-500 text-stone-950 font-bold'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {amt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <span className="block text-[11px] text-stone-400">Costo 1 Cartella</span>
                    <div className="flex items-center p-1 bg-stone-950 rounded-lg border border-stone-800">
                      {[5, 10, 15, 20].map((cost) => (
                        <button
                          key={cost}
                          onClick={() => handleUpdateRoomConfig({ cardCost: cost })}
                          className={`px-2.5 py-1.5 sm:py-1 text-xs font-mono-num rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            state.cardCost === cost
                              ? 'bg-amber-500 text-stone-950 font-bold'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {cost}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="block text-[11px] text-stone-400">Max Cartelle</span>
                    <div className="flex items-center p-1 bg-stone-950 rounded-lg border border-stone-800">
                      {[2, 4, 6, 8, 10].map((maxC) => (
                        <button
                          key={maxC}
                          onClick={() => handleUpdateRoomConfig({ maxCardsPerPlayer: maxC })}
                          className={`px-2.5 py-1.5 sm:py-1 text-xs font-mono-num rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            state.maxCardsPerPlayer === maxC
                              ? 'bg-amber-500 text-stone-950 font-bold'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {maxC}
                        </button>
                      ))}
                    </div>
                  </div>

                  {anyPlayerBroke && (
                    <button
                      onClick={handleRefillBrokePlayers}
                      className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      +50 gettoni a chi è a secco
                    </button>
                  )}

                  {state.roundNumber > 1 && (
                    <button
                      onClick={handleResetEntireSession}
                      className="px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-red-500/50 text-xs text-stone-300 hover:text-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Reset Gettoni
                    </button>
                  )}
                </div>
              </div>
            </MobileCollapsible>
          )}

          {/* Griglia Acquisto Personale (Sinistra) + Stato Tavolo e Montepremi (Destra) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
            {/* Pannello Giocatore Corrente */}
            <div className="lg:col-span-7 rounded-xl wood-walnut-frame p-1 sm:p-1.5">
              <div className="rounded-lg bg-baize-felt baize-stitched p-3.5 sm:p-6 space-y-4 sm:space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 sm:pb-4 border-b border-emerald-900/60">
                  <div>
                    <div className="text-xs text-amber-300 font-medium">
                      Scelta privata per {viewerPlayer?.name}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-display font-bold text-stone-100 mt-0.5">
                      Prendi le tue cartelle
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-black/40 border border-amber-500/40">
                    <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-base sm:text-lg font-mono-num font-bold text-amber-300">
                      {myTokens}
                    </span>
                    <span className="text-xs text-stone-300">gettoni</span>
                  </div>
                </div>

                {/* Selettore rapido Numero di Giocatori al Tavolo in Locale (da 2 a 12 Giocatori) */}
                {!isOnline && onSetLocalPlayerCount && (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-black/30 border border-emerald-900/70">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-stone-100">
                        <Users className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Giocatori al tavolo ({players.length} / 12)</span>
                      </div>
                      <div className="text-[11px] text-stone-300">
                        Tu + {players.length - 1} {players.length - 1 === 1 ? 'avversario CPU' : 'avversari CPU'} (ciascuno acquista cartelle e aumenta il montepremi)
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={players.length <= 2}
                        onClick={() => onSetLocalPlayerCount(players.length - 1)}
                        className="w-8 h-8 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-35 border border-stone-700 flex items-center justify-center text-stone-100 cursor-pointer"
                        aria-label="Rimuovi un giocatore CPU"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex items-center gap-1">
                        {[2, 4, 6, 8, 10, 12].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => onSetLocalPlayerCount(cnt)}
                            className={`px-2 py-1 rounded-md text-xs font-mono-num font-bold transition-colors cursor-pointer ${
                              players.length === cnt
                                ? 'bg-amber-500 text-stone-950'
                                : 'bg-stone-900/90 border border-stone-700 text-stone-300 hover:border-amber-500/60'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={players.length >= 12}
                        onClick={() => onSetLocalPlayerCount(players.length + 1)}
                        className="w-8 h-8 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-35 border border-stone-700 flex items-center justify-center text-stone-100 cursor-pointer"
                        aria-label="Aggiungi un giocatore CPU"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Controllo Acquisto Cartelle Personali */}
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-black/30 border border-emerald-900/70">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-stone-100">
                      Le tue cartelle personali ({myCards.length} / {state.maxCardsPerPlayer})
                    </div>
                    <div className="text-xs text-stone-300">
                      <strong className="font-mono-num text-amber-300">{state.cardCost} gettoni</strong> a cartella · numero di serie unico · 1 Serie da 6 copre tutti i 90 numeri.
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleRemoveCard}
                      disabled={myCards.length === 0}
                      className="w-10 h-10 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-35 border border-stone-700 flex items-center justify-center text-stone-100 cursor-pointer"
                      aria-label="Restituisci una cartella"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-8 text-center font-mono-num text-xl font-bold text-amber-300">
                      {myCards.length}
                    </span>
                    <button
                      onClick={() => handleBuyCards(1)}
                      disabled={myCards.length >= state.maxCardsPerPlayer || myTokens < state.cardCost}
                      className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-stone-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+1 ({state.cardCost})</span>
                    </button>
                    {state.maxCardsPerPlayer >= 6 && (
                      <button
                        onClick={() => handleBuyCards(6)}
                        disabled={
                          myCards.length + 6 > state.maxCardsPerPlayer ||
                          myTokens < state.cardCost * 6
                        }
                        title="Acquista una Serie completa di 6 cartelle consecutive con tutti i 90 numeri senza doppioni"
                        className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-35 text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>+ Serie da 6 ({state.cardCost * 6})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Opzione Gestione Tabellone (1 solo giocatore per stanza) */}
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-black/30 border border-amber-600/35">
                  <div className="space-y-1 max-w-md">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                      <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Tabellone del Banco (1 solo giocatore per stanza)</span>
                    </div>
                    <div className="text-xs text-stone-300 leading-relaxed">
                      {isViewerTabelloneOwner
                        ? 'Sei il Tabelloniere! Estrai dal panariello e giochi con le 6 cartelle madre del Tabellone.'
                        : state.tabelloneOwnerId
                        ? `Tabellone già assegnato a ${tabelloneOwner?.name || 'un giocatore'}.`
                        : `Prendi il Tabellone per ${tabelloneCost} gettoni: estrai i numeri e concorri ai premi con tutte e 6 le cartelle madre.`}
                    </div>
                  </div>

                  <button
                    onClick={handleToggleTabelloneClaim}
                    disabled={
                      Boolean(state.tabelloneOwnerId && !isViewerTabelloneOwner) ||
                      (!isViewerTabelloneOwner && myTokens < tabelloneCost)
                    }
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                      isViewerTabelloneOwner
                        ? 'bg-red-900/75 hover:bg-red-800 border border-red-400/60 text-red-100'
                        : 'brass-plaque hover:brightness-110'
                    }`}
                  >
                    <Crown className="w-4 h-4" />
                    <span>
                      {isViewerTabelloneOwner
                        ? `Rilascia Tabellone (+${tabelloneCost})`
                        : state.tabelloneOwnerId
                        ? `Preso da ${tabelloneOwner?.name}`
                        : `Prendi il Tabellone (${tabelloneCost})`}
                    </span>
                  </button>
                </div>

                {/* Conferma Pronto & Avvia (sempre subito raggiungibili prima dell'anteprima) */}
                <div className="pt-1 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
                  <button
                    onClick={handleToggleReady}
                    disabled={myCards.length === 0 && !isViewerTabelloneOwner}
                    className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                      isMyReady
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-100'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isMyReady ? 'Pronto per iniziare!' : 'Conferma le mie scelte'}</span>
                  </button>

                  {isHost && (
                    <button
                      onClick={handleStartRound}
                      disabled={state.cards.length === 0 && !state.tabelloneOwnerId}
                      className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-lg brass-plaque hover:brightness-110 active:scale-[0.98] disabled:opacity-40 font-bold text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Avvia Estrazione ({state.potTokens} gettoni)</span>
                    </button>
                  )}
                </div>

                {/* Anteprima espandibile delle cartelle acquistate dal giocatore corrente */}
                {myCards.length > 0 && (
                  <MobileCollapsible
                    title={`Anteprima delle tue ${myCards.length} ${
                      myCards.length === 1 ? 'cartella' : 'cartelle'
                    }`}
                    summary={`Tocca per vedere i numeri (${myCards
                      .slice(0, 3)
                      .map((c, i) => formatCardSerial(c.serialNumber || i + 1))
                      .join(', ')}${myCards.length > 3 ? '…' : ''})`}
                    icon={<Eye className="w-4 h-4 text-amber-300" />}
                    defaultOpen={false}
                    alwaysOpenOn="never"
                    className="rounded-xl bg-black/30 border border-emerald-900/70"
                    headerClassName="px-3.5 py-2.5"
                    bodyClassName="px-3 pb-3.5 sm:px-4 sm:pb-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
                      {myCards.map((card, idx) => (
                        <div key={card.id} className="rounded-lg tombola-paper-card p-2.5 sm:p-3">
                          <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-amber-900/30 text-xs font-bold text-stone-900">
                            <span className="font-mono-num text-red-900">
                              {formatCardSerial(card.serialNumber || idx + 1)}
                            </span>
                            <span className="font-mono-num text-amber-900">
                              Serie {card.seriesNumber || Math.floor(idx / 6) + 1}
                            </span>
                          </div>
                          <div className="space-y-1">
                            {[card.r0, card.r1, card.r2].map((row, rIdx) => (
                              <div key={rIdx} className="grid grid-cols-9 gap-0.5">
                                {row.map((cell, cIdx) => (
                                  <div
                                    key={cIdx}
                                    className={`h-7 rounded text-[11px] font-mono-num font-bold flex items-center justify-center ${
                                      cell > 0
                                        ? 'bg-[#fffdf9] text-stone-900 border border-amber-900/30'
                                        : 'bg-[#e5d5b5]/65'
                                    }`}
                                  >
                                    {cell > 0 ? cell : ''}
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </MobileCollapsible>
                )}
              </div>
            </div>

            {/* Colonna Destra: Giocatori al Tavolo + Montepremi (2-col Thumb Dock su mobile, colonna su desktop) */}
            <div className="lg:col-span-5 grid grid-cols-2 lg:grid-cols-1 gap-2 sm:gap-4 lg:space-y-5">
              <MobileCollapsible
                title={`Giocatori (${players.length})`}
                summary={`${state.readyPlayers.length}/${players.length} pronti`}
                icon={<Users className="w-4 h-4 text-amber-400" />}
                triggerLabel="Tavolo"
                compactMobileTrigger
                rightSlot={
                  <span className="hidden lg:inline text-xs font-mono-num text-stone-400">
                    Montepremi: <strong className="text-amber-300">{state.potTokens}</strong>
                  </span>
                }
                defaultOpen={false}
                alwaysOpenOn="lg"
                className="rounded-xl bg-[#16201a] border border-stone-800"
                bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5"
              >
                <div className="divide-y divide-stone-800/80 pt-1">
                  {players.map((p) => {
                    const bal = state.tokensByPlayer[p.id] ?? state.startingTokens;
                    const pSerials = serialsByPlayer[p.id] || [];
                    const count = pSerials.length;
                    const ownsTab = state.tabelloneOwnerId === p.id;
                    const ready = state.readyPlayers.includes(p.id);
                    const serialSummary =
                      count === 0
                        ? ''
                        : count <= 3
                        ? pSerials.map(formatCardSerial).join(', ')
                        : `${formatCardSerial(pSerials[0])}…${formatCardSerial(pSerials[count - 1])}`;
                    return (
                      <div key={p.id} className="py-2.5 sm:py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-stone-100 truncate">
                            {ownsTab && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            <span className="truncate">
                              {p.name}
                              {p.id === viewerId ? ' (Tu)' : ''}
                            </span>
                          </div>
                          <div className="text-xs text-stone-400 mt-0.5 truncate">
                            {ownsTab && <span className="text-amber-300">Tabellone</span>}
                            {ownsTab && count > 0 && <span className="mx-1">·</span>}
                            {count > 0 && (
                              <span>
                                {count} {count === 1 ? 'cartella' : 'cartelle'}{' '}
                                <span className="font-mono-num text-stone-500">({serialSummary})</span>
                              </span>
                            )}
                            {!ownsTab && count === 0 && <span>Nessuna cartella</span>}
                            <span className="mx-1.5" aria-hidden="true">&middot;</span>
                            <span className={ready ? 'text-emerald-400' : 'text-stone-500'}>
                              {ready ? 'Pronto' : 'In scelta'}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono-num font-bold text-amber-300">
                            {bal}
                          </div>
                          <div className="text-[11px] text-stone-500">gettoni</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </MobileCollapsible>

              {/* Anteprima Premi del Montepremi */}
              <MobileCollapsible
                title="Premi Turno"
                summary={`${state.potTokens} gettoni`}
                icon={<Trophy className="w-4 h-4 text-amber-400" />}
                triggerLabel="Premi"
                compactMobileTrigger
                rightSlot={
                  <span className="hidden lg:inline text-xs font-mono-num text-amber-300 font-bold">
                    {state.potTokens} gettoni
                  </span>
                }
                defaultOpen={false}
                alwaysOpenOn="lg"
                className="rounded-xl bg-[#16201a] border border-stone-800"
                bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5"
              >
                <div className="grid grid-cols-5 gap-1.5 sm:gap-2 pt-1">
                  {state.prizes.map((pr) => (
                    <div
                      key={pr.tier}
                      className="p-2 sm:p-2.5 rounded-lg bg-stone-950/70 border border-stone-800 text-center"
                    >
                      <div className="text-[9px] sm:text-[10px] font-mono-num font-bold text-amber-400 truncate">
                        {pr.tier}
                      </div>
                      <div className="text-xs sm:text-sm font-mono-num font-bold text-stone-100 mt-1">
                        +{pr.coins}
                      </div>
                    </div>
                  ))}
                </div>
              </MobileCollapsible>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          FASE 2 & 3: ESTRAZIONE IN CORSO (PLAYING) E FINE TURNO (ROUND_OVER)
         ======================================================================== */}
      {state.phase !== 'BUYING' && (
        <>
          {/* Pulsante Rivendicazione Premio (Ambo, Terna, Quaterna, Cinquina, Tombola) */}
          {state.phase === 'PLAYING' && myClaimablePrize && (
            <div className="relative rounded-xl wood-walnut-frame p-1 sm:p-1.5 shadow-[0_0_32px_rgba(245,158,11,0.35)]">
              <div className="rounded-lg bg-gradient-to-r from-amber-950/90 via-[#2a1d0d] to-amber-950/90 border border-amber-400/70 px-3.5 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full brass-plaque flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5 text-stone-950" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-display font-bold text-amber-200">
                      Hai completato {myClaimablePrize.tier}!
                    </div>
                    <p className="text-xs text-stone-200 truncate">
                      <span>{myClaimablePrize.cardLabel}</span>
                      <span className="mx-1.5" aria-hidden="true">&middot;</span>
                      <span className="font-mono-num text-amber-300">
                        [{myClaimablePrize.winningNumbers.slice(0, 5).join(', ')}]
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleClaimPrize}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-5 sm:px-6 py-3 rounded-lg brass-plaque hover:brightness-110 font-extrabold text-sm shadow-[0_0_24px_rgba(251,191,36,0.5)] transition-transform active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Rivendica {myClaimablePrize.tier}! (+{myClaimablePrize.coins})
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Banner Fine Turno */}
          {state.phase === 'ROUND_OVER' && (
            <div className="rounded-xl wood-walnut-frame p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-amber-300 text-sm font-bold">
                  <Sparkles className="w-4 h-4" />
                  <span>Turno #{state.roundNumber} Concluso · Tombola Assegnata!</span>
                </div>
                <p className="text-xs sm:text-sm text-stone-200">{state.announcement}</p>
              </div>
              {isHost ? (
                <button
                  onClick={handleNextRoundKeepTokens}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg brass-plaque hover:brightness-110 font-bold text-sm whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Prossimo Turno (Mantieni Gettoni)</span>
                </button>
              ) : (
                <span className="text-xs text-stone-300">
                  In attesa che l&apos;organizzatore avvii il turno #{state.roundNumber + 1}...
                </span>
              )}
            </div>
          )}

          {/* Stage Estrazione Animata + Albo Premi */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-5 items-stretch">
            {/* Panariello + Cippariello 3D Animato + Stato Blocco Chiusura Caselle */}
            <div className="lg:col-span-6 rounded-xl wood-walnut-frame p-1 sm:p-1.5">
              <div className="h-full rounded-lg bg-baize-felt baize-stitched p-2.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4">
                <div className="flex items-start gap-2.5 sm:gap-4">
                  {/* Cippariello 3D con animazione Pop-Out & Anello Ottone */}
                  <div className="flex flex-col items-center gap-1.5 sm:gap-2 shrink-0">
                    <div className="relative flex items-center justify-center w-16 h-16 sm:w-24 sm:h-24">
                      {!isDrawingAnim && lastDrawn && revealKey > 0 && (
                        <span
                          key={`ring-${revealKey}`}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-1 rounded-full border-2 border-amber-300/80 animate-brass-ring"
                        />
                      )}
                      <div
                        key={isDrawingAnim ? 'rolling' : `token-${revealKey}`}
                        className={`w-[62px] h-[62px] sm:w-22 sm:h-22 rounded-full wood-token-3d flex flex-col items-center justify-center shrink-0 ${
                          isDrawingAnim
                            ? 'scale-105 opacity-95'
                            : revealKey > 0
                            ? 'animate-cippariello-pop'
                            : ''
                        }`}
                      >
                        <span className="text-[8px] sm:text-[10px] font-mono-num uppercase tracking-widest text-amber-950/75 font-bold -mb-1">
                          N°
                        </span>
                        <span className="text-2xl sm:text-4xl font-display font-extrabold font-mono-num leading-none">
                          {displayedSmorfiaNum ?? '—'}
                        </span>
                      </div>
                    </div>
                    <div className="hidden sm:block">
                      <WickerPanarielloSvg isShaking={isDrawingAnim} />
                    </div>
                  </div>

                  {/* Testo Smorfia Napoletana & Riscontro Personale */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-amber-300 font-medium">
                      <span>
                        {isDrawingAnim
                          ? 'Estrazione dal panariello in corso...'
                          : inspectedNumber
                          ? `Smorfia consultata · N° ${inspectedNumber}`
                          : lastDrawn
                          ? `Numero Estratto (${state.drawnNumbers.length} di 90)`
                          : 'Panariello Pronto'}
                      </span>
                      {inspectedNumber && lastDrawn && inspectedNumber !== lastDrawn && (
                        <button
                          onClick={() => setInspectedNumber(null)}
                          className="text-stone-300 hover:text-amber-300 underline cursor-pointer whitespace-nowrap"
                        >
                          Ultimo ({lastDrawn})
                        </button>
                      )}
                    </div>

                    {isDrawingAnim ? (
                      <div className="py-3 space-y-1">
                        <div className="text-xl font-display font-bold text-amber-100">
                          Mescolando i cipparielli...
                        </div>
                        <p className="text-xs text-stone-300">
                          Preparati a controllare le tue cartelle.
                        </p>
                      </div>
                    ) : activeSmorfia ? (
                      <div key={`smorfia-${displayedSmorfiaNum}`} className="space-y-1.5 animate-smorfia-slide">
                        <div className="text-lg sm:text-2xl font-display font-bold text-amber-100 leading-tight">
                          {activeSmorfia.napoletano}{' '}
                          <span className="text-xs sm:text-sm font-sans font-normal text-stone-300">
                            ({activeSmorfia.italiano})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSmorfiaExpanded((v) => !v)}
                          className="w-full text-left text-xs sm:text-sm text-stone-200/95 leading-relaxed bg-black/25 px-2.5 py-2 sm:p-3 rounded-lg border border-amber-500/20 cursor-pointer sm:cursor-default"
                        >
                          <span className={smorfiaExpanded ? '' : 'line-clamp-2 sm:line-clamp-none'}>
                            {activeSmorfia.significato}
                          </span>
                          <span className="sm:hidden block text-[10px] text-amber-300/80 font-mono-num mt-1">
                            {smorfiaExpanded ? 'Riduci significato ▲' : 'Leggi tutto ▼'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="text-lg font-display font-semibold text-stone-100">
                          Pronti per la prima estrazione
                        </div>
                        <p className="text-xs text-stone-300 leading-relaxed">
                          {state.tabelloneOwnerId
                            ? `${tabelloneOwner?.name} gestisce il Tabellone e scuote il panariello.`
                            : 'L’organizzatore scuote il panariello per tutti i giocatori.'}
                        </p>
                      </div>
                    )}

                    {/* Feedback diretto per il giocatore corrente sull'ultimo numero */}
                    {!isDrawingAnim && lastDrawn && state.phase === 'PLAYING' && (
                      <div
                        className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                          viewerHasLastDrawnOpen
                            ? 'bg-amber-500/20 border border-amber-400/70 text-amber-100'
                            : viewerHasLastDrawnClosed
                            ? 'bg-emerald-950/60 border border-emerald-500/50 text-emerald-200'
                            : 'bg-black/30 border border-stone-700/60 text-stone-300'
                        }`}
                      >
                        {viewerHasLastDrawnOpen ? (
                          <>
                            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                            <span>
                              CE L&apos;HAI! Tocca il numero {lastDrawn} per chiudere la casella.
                            </span>
                          </>
                        ) : viewerHasLastDrawnClosed ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>Numero {lastDrawn} chiuso correttamente.</span>
                          </>
                        ) : (
                          <span>Il {lastDrawn} non è presente sulle tue cartelle.</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Ultimi 8 Numeri Estratti */}
                <div className="pt-3 border-t border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <span className="text-xs text-stone-300 shrink-0 mr-1">Ultimi:</span>
                    {state.drawnNumbers.length === 0 ? (
                      <span className="text-xs text-stone-400">90 numeri nel panariello</span>
                    ) : (
                      state.drawnNumbers
                        .slice(-8)
                        .reverse()
                        .map((num, idx) => (
                          <button
                            key={num}
                            onClick={() => setInspectedNumber(num)}
                            title={`${num} · ${SMORFIA_NAPOLETANA[num].napoletano}`}
                            className={`w-9 h-9 rounded-full wood-token-3d flex items-center justify-center text-xs font-mono-num font-extrabold shrink-0 cursor-pointer transition-transform hover:scale-110 ${
                              idx === 0 ? 'ring-2 ring-amber-300 scale-105' : 'opacity-90'
                            }`}
                          >
                            {num}
                          </button>
                        ))
                    )}
                  </div>
                  <span className="text-xs text-amber-200/90 truncate max-w-full">
                    {state.announcement}
                  </span>
                </div>

                {/* Barra Blocco Automatico Premio da Rivendicare (Blocca sia Auto che Manuale!) */}
                {state.phase === 'PLAYING' && isExtractionLockedByPrize && (
                  <div className="px-3.5 py-2.5 rounded-lg border bg-amber-500/20 border-amber-400/80 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>
                        Estrazione in pausa automatica:{' '}
                        <strong>
                          {pendingPrizeTier} completato al tavolo!
                        </strong>{' '}
                        In attesa che il vincitore rivendichi il premio.
                      </span>
                    </div>
                  </div>
                )}

                {/* Barra Stato Chiusura Caselle (Blocca la prossima estrazione) */}
                {state.phase === 'PLAYING' && !state.autoBeanMode && state.drawnNumbers.length > 0 && (
                  <div
                    className={`px-3.5 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      isExtractionLockedByPending
                        ? 'bg-amber-950/60 border-amber-500/50 text-amber-100'
                        : isExtractionLockedByPrize
                        ? 'bg-stone-900/70 border-stone-700 text-stone-300'
                        : 'bg-emerald-950/50 border-emerald-600/50 text-emerald-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExtractionLockedByPending ? (
                        <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : isExtractionLockedByPrize ? (
                        <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                      ) : (
                        <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {isExtractionLockedByPending ? (
                        <span className="truncate">
                          In attesa chiusura caselle:{' '}
                          <strong>
                            {pendingParticipants
                              .map((p) => `${p.playerName} (${p.totalOpen})`)
                              .join(', ')}
                          </strong>
                        </span>
                      ) : isExtractionLockedByPrize ? (
                        <span>
                          Caselle chiuse, ma l&apos;estrazione resta bloccata finché non viene riscattato <strong>{pendingPrizeTier}</strong>.
                        </span>
                      ) : (
                        <span>
                          Tutti hanno chiuso le caselle: <strong>pronti per il prossimo numero!</strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Controlli Estrazione (Solo Tabelloniere o Host se Tabellone libero) */}
                {canViewerDraw ? (
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      onClick={drawNextNumber}
                      disabled={
                        state.phase !== 'PLAYING' ||
                        state.drawnNumbers.length >= 90 ||
                        isExtractionLocked ||
                        isDrawingAnim
                      }
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg brass-plaque hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isExtractionLocked ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <Shuffle className="w-4 h-4" />
                      )}
                      <span>
                        {isExtractionLockedByPrize
                          ? `Premio ${pendingPrizeTier} da rivendicare...`
                          : isExtractionLockedByPending
                          ? 'Attendi chiusura caselle...'
                          : isDrawingAnim
                          ? 'Estrazione...'
                          : 'Scuoti Panariello ed Estrai'}
                      </span>
                    </button>
                    <button
                      onClick={() => setAutoDrawActive((prev) => !prev)}
                      disabled={state.phase !== 'PLAYING' || state.drawnNumbers.length >= 90}
                      className={`flex items-center justify-center gap-2 px-4 py-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        autoDrawActive
                          ? 'bg-red-900/75 border-red-400/70 text-red-100 hover:bg-red-900'
                          : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      {autoDrawActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>
                        {autoDrawActive
                          ? isExtractionLockedByPrize
                            ? 'Auto (Pausa Premio)'
                            : 'Ferma Auto'
                          : 'Auto'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="px-4 py-2.5 rounded-lg bg-black/35 border border-emerald-800/60 text-xs text-stone-200">
                    Il panariello è gestito da{' '}
                    <strong className="text-amber-300">
                      {tabelloneOwner?.name || onlineRoom?.hostName || 'Il Banco'}
                    </strong>
                    : chiudi le tue caselle per sbloccare l&apos;estrazione successiva.
                  </div>
                )}
              </div>
            </div>

            {/* Albo dei Premi & Gettoni Giocatori (Collassabile su mobile, sempre aperto su desktop) */}
            <MobileCollapsible
              title="Albo dei Premi"
              summary={(() => {
                const nextP = state.prizes.find((p) => p.winnerName === null);
                const wonCount = state.prizes.filter((p) => p.winnerName !== null).length;
                return nextP
                  ? `In palio: ${nextP.tier} (+${nextP.coins}) · ${wonCount}/5 assegnati`
                  : 'Tutti i 5 premi assegnati!';
              })()}
              icon={<Trophy className="w-4 h-4 text-amber-400" />}
              rightSlot={
                <span className="brass-plaque px-2 sm:px-2.5 py-0.5 rounded text-[10px] sm:text-xs font-mono-num font-bold">
                  {state.potTokens} Gettoni
                </span>
              }
              defaultOpen={false}
              alwaysOpenOn="lg"
              className="lg:col-span-6 rounded-xl wood-walnut-frame flex flex-col justify-between"
              bodyClassName="px-3.5 pb-3.5 sm:px-5 sm:pb-5 flex-1 flex flex-col justify-between gap-3.5 sm:gap-4"
            >
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-2.5 pt-1">
                {state.prizes.map((pr) => {
                  const isWon = pr.winnerName !== null;
                  const isJustWon = glowingPrizeTier === pr.tier;
                  return (
                    <div
                      key={pr.tier}
                      className={`p-2.5 sm:p-3 rounded-lg border transition-all flex flex-col justify-between last:col-span-2 sm:last:col-span-1 ${
                        isJustWon
                          ? 'bg-amber-900/70 border-amber-300 text-amber-50 ring-2 ring-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.55)] scale-[1.03]'
                          : isWon
                          ? 'bg-amber-950/50 border-amber-400/80 text-amber-100 shadow-[0_0_15px_rgba(245,158,11,0.18)]'
                          : 'bg-[#14100d]/90 border-stone-800 text-stone-300'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-mono-num">
                          <span className="font-bold text-amber-400">{pr.tier}</span>
                          <span>+{pr.coins}</span>
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{pr.label}</div>
                      </div>

                      <div className="mt-2.5 sm:mt-3 pt-2 border-t border-stone-800/80 text-xs">
                        {isWon ? (
                          <div>
                            <div className="font-semibold text-amber-300 truncate">
                              {pr.winnerName}
                            </div>
                            {pr.cardSerialLabel && (
                              <div className="text-[10px] font-mono-num text-amber-200/80 truncate mt-0.5">
                                {pr.cardSerialLabel.replace('Cartella ', '')}
                              </div>
                            )}
                            <div className="text-[11px] font-mono-num text-stone-400 truncate mt-0.5">
                              [{pr.winningNumbers.slice(0, 5).join(', ')}]
                            </div>
                          </div>
                        ) : (
                          <span className="text-stone-500">In palio</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Barra sintetica gettoni al tavolo */}
              <div className="pt-3 border-t border-stone-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-300">
                <span className="text-stone-400 font-medium">Gettoni:</span>
                {players.map((p) => {
                  const bal = state.tokensByPlayer[p.id] ?? state.startingTokens;
                  const isTab = state.tabelloneOwnerId === p.id;
                  return (
                    <span key={p.id} className="inline-flex items-center gap-1">
                      {isTab && <Crown className="w-3 h-3 text-amber-400" />}
                      <span className={p.id === viewerId ? 'text-amber-300 font-semibold' : ''}>
                        {p.name}
                      </span>
                      <span className="font-mono-num text-stone-400">{bal}</span>
                    </span>
                  );
                })}
              </div>
            </MobileCollapsible>
          </div>

          {/* Area Principale: Tabellone (espandibile su mobile) + SOLO le proprie Cartelle */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
            {showInteractiveTabellone && (
              <MobileCollapsible
                title={
                  isViewerTabelloneOwner
                    ? 'Il Tuo Tabellone (6 Cartelle)'
                    : 'Tabellone del Banco'
                }
                summary={
                  myPending && myPending.openTabelloneCells > 0
                    ? `${myPending.openTabelloneCells} numeri da chiudere sul Tabellone · Tocca per aprire`
                    : `${state.drawnNumbers.length}/90 estratti · Tocca per aprire il Tabellone`
                }
                icon={<Crown className="w-4 h-4 text-amber-400" />}
                rightSlot={
                  <span className="text-xs font-mono-num text-amber-300 shrink-0">
                    {90 - state.drawnNumbers.length} rim.
                  </span>
                }
                defaultOpen={myCards.length === 0}
                inlineWhen={myCards.length === 0}
                alwaysOpenOn="xl"
                className={`xl:col-span-5 rounded-xl wood-walnut-frame ${
                  myPending && myPending.openTabelloneCells > 0 ? 'ring-2 ring-amber-400/80' : ''
                }`}
                bodyClassName="px-3 pb-3 sm:px-5 sm:pb-5 space-y-2.5 sm:space-y-3"
              >
                <p className="text-[11px] sm:text-xs text-stone-400">
                  {isViewerTabelloneOwner && !state.autoBeanMode
                    ? 'Tocca i numeri estratti evidenziati per chiuderli'
                    : 'I cipparielli estratti si illuminano sul tabellone'}
                </p>

                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  {TABELLONE_BLOCKS.map((block, bIdx) => (
                    <div
                      key={bIdx}
                      className="p-1.5 sm:p-2.5 rounded-lg bg-baize-felt border border-amber-900/50 space-y-1 sm:space-y-1.5 shadow-inner"
                    >
                      {block.map((row, rIdx) => (
                        <div key={rIdx} className="grid grid-cols-5 gap-1">
                          {row.map((num) => {
                            const isDrawn = drawnSet.has(num);
                            const isTabClosed = state.tabelloneOwnerId
                              ? tabelloneMarkedSet.has(num)
                              : isDrawn;
                            const needsTabClick =
                              isViewerTabelloneOwner && isDrawn && !isTabClosed && !state.autoBeanMode;
                            const isLatest = lastDrawn === num;
                            const isInspected = inspectedNumber === num;

                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => handleTabelloneCellClick(num)}
                                title={
                                  needsTabClick
                                    ? `Tocca per chiudere il ${num} sul Tabellone!`
                                    : `${num} · ${SMORFIA_NAPOLETANA[num].napoletano}`
                                }
                                className={`aspect-square rounded-full text-xs font-mono-num font-bold flex items-center justify-center transition-all cursor-pointer ${
                                  needsTabClick
                                    ? 'bg-amber-300 text-red-950 ring-2 ring-red-500 scale-110 z-10 animate-pulse'
                                    : isLatest && isTabClosed
                                    ? 'wood-token-3d ring-2 ring-amber-200 scale-110 z-10'
                                    : isTabClosed
                                    ? 'wood-token-3d'
                                    : isInspected
                                    ? 'bg-stone-700 text-amber-200 ring-1 ring-amber-400'
                                    : 'bg-black/35 text-stone-400 hover:bg-black/55 hover:text-stone-200 border border-emerald-950/80'
                                }`}
                              >
                                {num}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </MobileCollapsible>
            )}

            {/* Area Cartelle Personali (SOLO quelle del viewerId corrente!) */}
            <div className={`${showInteractiveTabellone ? 'xl:col-span-7' : 'xl:col-span-12'} space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-display font-semibold text-stone-100">
                    Le Tue Cartelle Personali ({myCards.length})
                  </h2>
                  <p className="text-xs text-stone-400">
                    {state.autoBeanMode
                      ? 'Copertura automatica attiva.'
                      : myPending && myPending.openCardCells > 0
                      ? `Hai ${myPending.openCardCells} ${
                          myPending.openCardCells === 1 ? 'casella estratta' : 'caselle estratte'
                        } da toccare per posare il ${markerStyle === 'BEAN' ? 'fagiolo' : 'gettone'}.`
                      : 'Vista privata: solo tu vedi le tue cartelle. Tocca i numeri estratti per coprirli.'}
                  </p>
                </div>
              </div>

              {myCards.length === 0 ? (
                <div className="rounded-xl bg-[#16201a] border border-stone-800 p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-stone-200">
                    {isViewerTabelloneOwner
                      ? 'In questo turno stai giocando direttamente con le 6 cartelle madre del Tabellone.'
                      : 'Non hai acquistato cartelle per questo turno.'}
                  </p>
                  <p className="text-xs text-stone-400">
                    {isViewerTabelloneOwner
                      ? 'Tocca i numeri estratti sul Tabellone qui a fianco per chiudere le caselle e vincere i premi!'
                      : 'Potrai acquistare nuove cartelle nel turno successivo.'}
                  </p>
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 ${
                    showInteractiveTabellone ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'
                  } gap-4`}
                >
                  {myCards.map((card, idx) => {
                    const markedSet = new Set(card.marked);
                    const openCount = getCardNumbers(card).filter(
                      (n) => drawnSet.has(n) && !markedSet.has(n)
                    ).length;

                    return (
                      <div
                        key={card.id}
                        className={`rounded-xl tombola-paper-card p-2 sm:p-4 transition-transform ${
                          openCount > 0 ? 'ring-2 ring-amber-400' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1 sm:pb-2 mb-1.5 sm:mb-3 border-b-2 border-amber-900/30">
                          <div className="min-w-0 flex items-baseline gap-1.5 sm:gap-2">
                            <span className="text-xs sm:text-sm font-display font-bold text-stone-900 truncate">
                              {card.playerName}
                            </span>
                            <span className="text-xs font-mono-num font-extrabold text-red-900 shrink-0">
                              {formatCardSerial(card.serialNumber || idx + 1)}
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-mono-num text-amber-900/80 shrink-0">
                              S.{card.seriesNumber || Math.floor(idx / 6) + 1}
                            </span>
                          </div>
                          <span className="text-xs font-mono-num font-bold text-red-900 shrink-0">
                            {markedSet.size}/15
                          </span>
                        </div>

                        <div className="grid grid-rows-3 gap-1 sm:gap-1.5 bg-amber-900/15 p-1 sm:p-2 rounded-lg border-2 border-amber-900/40">
                          {[card.r0, card.r1, card.r2].map((row, rIdx) => (
                            <div key={rIdx} className="grid grid-cols-9 gap-0.5 sm:gap-1">
                              {row.map((cellNum, cIdx) => {
                                if (cellNum <= 0) {
                                  return (
                                    <div
                                      key={cIdx}
                                      className="h-11 sm:h-11 rounded bg-[#e5d5b5]/70 border border-amber-900/20"
                                    />
                                  );
                                }
                                const isMarked = markedSet.has(cellNum);
                                const isDrawnButUnmarked = !isMarked && drawnSet.has(cellNum);

                                return (
                                  <button
                                    key={cIdx}
                                    type="button"
                                    onClick={() => handleManualCardCellClick(card.id, cellNum)}
                                    className={`h-11 sm:h-11 rounded font-mono-num text-[13px] sm:text-sm font-extrabold flex items-center justify-center transition-all relative cursor-pointer active:scale-95 ${
                                      isMarked
                                        ? 'bg-[#efe2c6] text-stone-900 border-2 border-amber-900/60 shadow-inner'
                                        : isDrawnButUnmarked
                                        ? 'bg-amber-300 text-red-950 ring-2 ring-red-600 scale-105 z-10 animate-pulse'
                                        : 'bg-[#fffdf9] text-stone-900 hover:bg-amber-50 border border-amber-900/35'
                                    }`}
                                  >
                                    <span
                                      className={
                                        isMarked && markerStyle === 'CHIP'
                                          ? 'relative z-10 text-white drop-shadow'
                                          : ''
                                      }
                                    >
                                      {cellNum}
                                    </span>
                                    {isMarked && (
                                      <CartellaMarkerOverlay num={cellNum} style={markerStyle} />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Modale sola lettura: Numeri Usciti (per giocatori che non gestiscono il Tabellone) */}
      {showDrawnHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-xl wood-walnut-frame flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-stone-800">
              <div>
                <h2 className="text-lg font-display font-bold text-amber-300">
                  Numeri Estratti finora ({state.drawnNumbers.length}/90)
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Riepilogo in sola lettura · Il Tabellone è gestito da{' '}
                  {tabelloneOwner?.name || onlineRoom?.hostName || 'Il Banco'}
                </p>
              </div>
              <button
                onClick={() => setShowDrawnHistoryModal(false)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                aria-label="Chiudi numeri estratti"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 sm:p-5 overflow-y-auto grid grid-cols-6 sm:grid-cols-10 gap-1.5 bg-[#121a16]">
              {Array.from({ length: 90 }, (_, i) => i + 1).map((num) => {
                const isDrawn = drawnSet.has(num);
                const isLatest = lastDrawn === num;
                return (
                  <button
                    key={num}
                    onClick={() => {
                      setInspectedNumber(num);
                      setShowDrawnHistoryModal(false);
                    }}
                    className={`aspect-square rounded-full text-xs font-mono-num font-bold flex items-center justify-center cursor-pointer ${
                      isLatest
                        ? 'wood-token-3d ring-2 ring-amber-200'
                        : isDrawn
                        ? 'wood-token-3d'
                        : 'bg-stone-900 text-stone-600 border border-stone-800'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Libro della Smorfia Napoletana Modal (1-90 Searchable Dictionary) */}
      {showSmorfiaBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-xl wood-walnut-frame flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-stone-800">
              <div>
                <h2 className="text-xl font-display font-bold text-amber-300">
                  Libro della Smorfia Napoletana (1–90)
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Cerca un numero, una voce dialettale o il significato tradizionale
                </p>
              </div>
              <button
                onClick={() => setShowSmorfiaBook(false)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                aria-label="Chiudi Libro della Smorfia"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-stone-800 bg-[#121a16]">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={smorfiaSearch}
                  onChange={(e) => setSmorfiaSearch(e.target.value)}
                  placeholder="Cerca 47, 'O Muorto, paura, fortuna..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-stone-900 border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#121a16]">
              {filteredSmorfiaList.map((entry) => {
                const isDrawn = drawnSet.has(entry.number);
                return (
                  <div
                    key={entry.number}
                    className={`p-3.5 rounded-lg border flex items-start gap-3.5 ${
                      isDrawn
                        ? 'bg-amber-950/35 border-amber-500/50'
                        : 'bg-stone-900/70 border-stone-800'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-mono-num font-bold text-sm shrink-0 ${
                        isDrawn ? 'wood-token-3d' : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      {entry.number}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-display font-bold text-amber-200">
                          {entry.napoletano}
                        </span>
                        <span className="text-xs text-stone-400">({entry.italiano})</span>
                        {isDrawn && (
                          <span className="text-[11px] font-mono-num text-emerald-400">
                            · Già estratto
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                        {entry.significato}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* Animazione Festosa Coriandoli & Bagliore alla Rivendicazione di un Premio */}
      {activeCelebration && (
        <PrizeCelebrationOverlay
          claim={activeCelebration}
          onDismiss={() => setActiveCelebration(null)}
        />
      )}
    </div>
  );
};
