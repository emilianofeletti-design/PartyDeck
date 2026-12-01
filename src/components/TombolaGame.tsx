import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Shuffle,
  BookOpen,
  Search,
  X,
  Wifi,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { SMORFIA_NAPOLETANA } from '../data/smorfiaNapoletana';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc } from '../services/roomService';

interface TombolaGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
}

type PrizeTier = 'AMBO' | 'TERNA' | 'QUATERNA' | 'CINQUINA' | 'TOMBOLA';
type MarkerStyle = 'BEAN' | 'CHIP';

interface PrizeRecord {
  tier: PrizeTier;
  label: string;
  targetCount: number;
  coins: number;
  winnerName: string | null;
  winnerPlayerId: string | null;
  winningNumbers: number[];
  cardId: string | null;
}

interface TombolaCard {
  id: string;
  playerId: string;
  playerName: string;
  grid: (number | null)[][];
  marked: Set<number>;
}

const INITIAL_PRIZES: PrizeRecord[] = [
  { tier: 'AMBO', label: '2 numeri in riga', targetCount: 2, coins: 15, winnerName: null, winnerPlayerId: null, winningNumbers: [], cardId: null },
  { tier: 'TERNA', label: '3 numeri in riga', targetCount: 3, coins: 30, winnerName: null, winnerPlayerId: null, winningNumbers: [], cardId: null },
  { tier: 'QUATERNA', label: '4 numeri in riga', targetCount: 4, coins: 60, winnerName: null, winnerPlayerId: null, winningNumbers: [], cardId: null },
  { tier: 'CINQUINA', label: '5 numeri in riga', targetCount: 5, coins: 120, winnerName: null, winnerPlayerId: null, winningNumbers: [], cardId: null },
  { tier: 'TOMBOLA', label: 'Tutti i 15 numeri', targetCount: 15, coins: 300, winnerName: null, winnerPlayerId: null, winningNumbers: [], cardId: null },
];

// Classic 6 Neapolitan Tabellone blocks (each block is 3 rows x 5 cols = 15 numbers)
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
    {/* Manico intrecciato */}
    <path
      d="M18 22 C18 9, 46 9, 46 22"
      fill="none"
      stroke="url(#wickerRim)"
      strokeWidth="4"
      strokeLinecap="round"
    />
    {/* Corpo del cesto in vimini */}
    <path
      d="M12 24 L52 24 L46 54 C45 57, 39 59, 32 59 C25 59, 19 57, 18 54 Z"
      fill="url(#wickerBody)"
      stroke="#52300b"
      strokeWidth="2"
    />
    {/* Intreccio orizzontale del panariello */}
    <path d="M14 32 Q32 35 50 32" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    <path d="M16 40 Q32 43 48 40" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    <path d="M17 48 Q32 51 47 48" stroke="#52300b" strokeWidth="1.6" fill="none" opacity="0.75" />
    {/* Intreccio verticale */}
    <line x1="24" y1="25" x2="25" y2="57" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    <line x1="32" y1="25" x2="32" y2="58" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    <line x1="40" y1="25" x2="39" y2="57" stroke="#f3c98b" strokeWidth="1.3" opacity="0.45" />
    {/* Bordo superiore */}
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
      {/* Sagoma organica del fagiolo borlotto napoletano */}
      <path
        d="M8 5 C15 2, 27 3, 31 9 C35 15, 31 23, 23 23 C17 23, 15 19, 11 20 C6 21, 2 16, 3 10 C4 7, 6 6, 8 5 Z"
        fill={`url(#beanGrad-${num})`}
        stroke="#3b1909"
        strokeWidth="1.2"
      />
      {/* Macchioline tipiche del borlotto */}
      <circle cx="13" cy="10" r="1.4" fill="#421808" opacity="0.65" />
      <circle cx="22" cy="14" r="1.8" fill="#421808" opacity="0.65" />
      <circle cx="25" cy="9" r="1.1" fill="#421808" opacity="0.55" />
      {/* Riflesso lucido */}
      <path d="M10 8 Q18 6 24 9" stroke="#f7dfc6" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity="0.65" />
    </svg>
  );
};

function generateSingleTombolaCard(id: string, playerId: string, playerName: string): TombolaCard {
  const grid: (number | null)[][] = [
    Array(9).fill(null),
    Array(9).fill(null),
    Array(9).fill(null),
  ];

  const rowCols: number[][] = [[], [], []];
  for (let r = 0; r < 3; r++) {
    const available = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (let i = available.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [available[i], available[j]] = [available[j], available[i]];
    }
    rowCols[r] = available.slice(0, 5).sort((a, b) => a - b);
  }

  for (let col = 0; col < 9; col++) {
    const min = col === 0 ? 1 : col * 10;
    const max = col === 8 ? 90 : col * 10 + 9;
    const pool: number[] = [];
    for (let n = min; n <= max; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const activeRows = [0, 1, 2].filter((r) => rowCols[r].includes(col));
    const chosen = pool.slice(0, activeRows.length).sort((a, b) => a - b);
    activeRows.forEach((r, idx) => {
      grid[r][col] = chosen[idx];
    });
  }

  return {
    id,
    playerId,
    playerName,
    grid,
    marked: new Set<number>(),
  };
}

interface FirestoreCardRecord {
  id: string;
  playerId: string;
  playerName: string;
  r0: number[];
  r1: number[];
  r2: number[];
  marked: number[];
}

function serializeCard(c: TombolaCard): FirestoreCardRecord {
  return {
    id: c.id,
    playerId: c.playerId,
    playerName: c.playerName,
    r0: c.grid[0].map((v) => (v === null ? -1 : v)),
    r1: c.grid[1].map((v) => (v === null ? -1 : v)),
    r2: c.grid[2].map((v) => (v === null ? -1 : v)),
    marked: Array.from(c.marked),
  };
}

function deserializeCard(c: FirestoreCardRecord): TombolaCard {
  return {
    id: c.id,
    playerId: c.playerId,
    playerName: c.playerName,
    grid: [
      c.r0.map((v) => (v === -1 ? null : v)),
      c.r1.map((v) => (v === -1 ? null : v)),
      c.r2.map((v) => (v === -1 ? null : v)),
    ],
    marked: new Set(c.marked || []),
  };
}

export const TombolaGame: React.FC<TombolaGameProps> = ({
  players,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  onPushGameState,
}) => {
  const isOnline = Boolean(onlineRoom && onPushGameState);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  const [cardsPerPlayer, setCardsPerPlayer] = useState<number>(2);
  const [autoBeanMode, setAutoBeanMode] = useState<boolean>(true);
  const [markerStyle, setMarkerStyle] = useState<MarkerStyle>('BEAN');
  const [autoDrawActive, setAutoDrawActive] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [isShaking, setIsShaking] = useState<boolean>(false);
  const [activePlayerFilter, setActivePlayerFilter] = useState<string>(
    isOnline && currentUid ? currentUid : 'ALL'
  );
  const [inspectedNumber, setInspectedNumber] = useState<number | null>(null);
  const [showSmorfiaBook, setShowSmorfiaBook] = useState<boolean>(false);
  const [smorfiaSearch, setSmorfiaSearch] = useState<string>('');

  const [drawnNumbers, setDrawnNumbers] = useState<number[]>([]);
  const [cards, setCards] = useState<TombolaCard[]>([]);
  const [prizes, setPrizes] = useState<PrizeRecord[]>(INITIAL_PRIZES);
  const [announcement, setAnnouncement] = useState<string>(
    'Panariello di vimini pronto: estrai il primo cippariello in legno da 1 a 90.'
  );
  const [gameOver, setGameOver] = useState<boolean>(false);

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const pushToOnline = useCallback(
    async (
      nextDrawn: number[],
      nextCards: TombolaCard[],
      nextPrizes: PrizeRecord[],
      nextAnnouncement: string,
      nextGameOver: boolean
    ) => {
      if (!isOnline || !onPushGameState) return;
      await onPushGameState({
        kind: 'TOMBOLA',
        drawnNumbers: nextDrawn,
        cards: nextCards.map(serializeCard),
        prizes: nextPrizes,
        announcement: nextAnnouncement,
        gameOver: nextGameOver,
      });
    },
    [isOnline, onPushGameState]
  );

  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as {
      kind?: string;
      drawnNumbers?: number[];
      cards?: FirestoreCardRecord[];
      prizes?: PrizeRecord[];
      announcement?: string;
      gameOver?: boolean;
    };
    if (gs.kind !== 'TOMBOLA') return;
    if (Array.isArray(gs.drawnNumbers)) setDrawnNumbers(gs.drawnNumbers);
    if (Array.isArray(gs.cards)) setCards(gs.cards.map(deserializeCard));
    if (Array.isArray(gs.prizes)) setPrizes(gs.prizes);
    if (typeof gs.announcement === 'string') setAnnouncement(gs.announcement);
    if (typeof gs.gameOver === 'boolean') setGameOver(gs.gameOver);
  }, [isOnline, onlineRoom?.gameState]);

  const initNewMatch = useCallback(
    (numCards: number) => {
      const generated: TombolaCard[] = [];
      players.forEach((p) => {
        for (let c = 1; c <= numCards; c++) {
          generated.push(generateSingleTombolaCard(`${p.id}-C${c}`, p.id, p.name));
        }
      });
      const resetPrizes = INITIAL_PRIZES.map((pr) => ({ ...pr, winningNumbers: [] }));
      const msg = 'Nuove cartelle napoletane su carta avorio distribuite al tavolo. Buona fortuna!';
      setCards(generated);
      setDrawnNumbers([]);
      setPrizes(resetPrizes);
      setAutoDrawActive(false);
      setGameOver(false);
      setInspectedNumber(null);
      setAnnouncement(msg);

      if (isOnline && isHost) {
        void pushToOnline([], generated, resetPrizes, msg, false);
      }
    },
    [players, isOnline, isHost, pushToOnline]
  );

  useEffect(() => {
    if (isOnline) {
      const gs = onlineRoom?.gameState as { kind?: string } | undefined;
      if (gs?.kind !== 'TOMBOLA' && isHost && players.length > 0) {
        initNewMatch(cardsPerPlayer);
      }
    } else {
      initNewMatch(cardsPerPlayer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsPerPlayer, isOnline, isHost]);

  const drawnSet = useMemo(() => new Set(drawnNumbers), [drawnNumbers]);
  const lastDrawn = drawnNumbers.length > 0 ? drawnNumbers[drawnNumbers.length - 1] : null;
  const displayedSmorfiaNum = inspectedNumber ?? lastDrawn;
  const activeSmorfia = displayedSmorfiaNum ? SMORFIA_NAPOLETANA[displayedSmorfiaNum] : null;

  const evaluatePrizes = useCallback(
    (updatedCards: TombolaCard[], currentPrizes: PrizeRecord[], fallbackMsg: string) => {
      const nextPrizes = currentPrizes.map((p) => ({ ...p }));
      let anyNewPrize = false;
      let tombolaWinnerId: string | null = null;
      let nextMsg = fallbackMsg;

      for (let i = 0; i < nextPrizes.length; i++) {
        const pr = nextPrizes[i];
        if (pr.winnerName !== null) continue;

        if (pr.tier !== 'TOMBOLA') {
          for (const card of updatedCards) {
            for (let r = 0; r < 3; r++) {
              const rowNums = card.grid[r].filter((n): n is number => n !== null);
              const markedRowNums = rowNums.filter((n) => card.marked.has(n));
              if (markedRowNums.length >= pr.targetCount) {
                pr.winnerName = card.playerName;
                pr.winnerPlayerId = card.playerId;
                pr.winningNumbers = markedRowNums;
                pr.cardId = card.id;
                anyNewPrize = true;
                nextMsg = `${card.playerName} conquista ${pr.tier} (+${pr.coins} gettoni) sulla cartella #${card.id.split('-').pop()}!`;
                break;
              }
            }
            if (pr.winnerName) break;
          }
          if (anyNewPrize) break;
        } else {
          for (const card of updatedCards) {
            if (card.marked.size === 15) {
              pr.winnerName = card.playerName;
              pr.winnerPlayerId = card.playerId;
              pr.winningNumbers = Array.from(card.marked);
              pr.cardId = card.id;
              anyNewPrize = true;
              tombolaWinnerId = card.playerId;
              nextMsg = `TOMBOLA! ${card.playerName} ha coperto tutti i 15 numeri della cartella!`;
              break;
            }
          }
        }
      }

      if (anyNewPrize) {
        tabletopSound.playPrizeFanfare();
        setPrizes(nextPrizes);
        setAnnouncement(nextMsg);
        if (tombolaWinnerId) {
          setAutoDrawActive(false);
          setGameOver(true);
          onRecordWin(tombolaWinnerId);
        }
      } else {
        setAnnouncement(nextMsg);
      }

      return { nextPrizes, nextMsg, ended: Boolean(tombolaWinnerId) };
    },
    [onRecordWin]
  );

  const drawNextNumber = useCallback(() => {
    if (gameOver || drawnNumbers.length >= 90) return;
    if (isOnline && !isHost) return;

    const remaining: number[] = [];
    for (let n = 1; n <= 90; n++) {
      if (!drawnSet.has(n)) remaining.push(n);
    }
    if (remaining.length === 0) return;

    const picked = remaining[Math.floor(Math.random() * remaining.length)];
    tabletopSound.playPanarielloShake();
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);

    const nextDrawn = [...drawnNumbers, picked];
    setDrawnNumbers(nextDrawn);
    setInspectedNumber(null);

    const updatedCards = cards.map((card) => {
      const owner = players.find((p) => p.id === card.playerId);
      const shouldAutoMark = autoBeanMode || (owner?.isBot ?? false);
      if (!shouldAutoMark) return card;

      const hasNumber = card.grid.some((row) => row.includes(picked));
      if (!hasNumber) return card;

      const nextMarked = new Set(card.marked);
      nextMarked.add(picked);
      return { ...card, marked: nextMarked };
    });

    setCards(updatedCards);
    const entry = SMORFIA_NAPOLETANA[picked];
    const baseMsg = `Estratto il ${picked}: ${entry.napoletano} (${entry.italiano})`;
    const { nextPrizes, nextMsg, ended } = evaluatePrizes(updatedCards, prizes, baseMsg);

    if (isOnline) {
      void pushToOnline(nextDrawn, updatedCards, nextPrizes, nextMsg, ended);
    }
  }, [
    gameOver,
    drawnNumbers,
    drawnSet,
    cards,
    players,
    autoBeanMode,
    evaluatePrizes,
    prizes,
    isOnline,
    isHost,
    pushToOnline,
  ]);

  useEffect(() => {
    if (!autoDrawActive || gameOver || (isOnline && !isHost)) return;
    const timer = setInterval(() => {
      drawNextNumber();
    }, 3200);
    return () => clearInterval(timer);
  }, [autoDrawActive, gameOver, drawNextNumber, isOnline, isHost]);

  const handleManualCellClick = (cardId: string, num: number | null) => {
    if (num === null || gameOver) return;
    const targetCard = cards.find((c) => c.id === cardId);
    if (!targetCard) return;

    if (isOnline && currentUid && targetCard.playerId !== currentUid && !isHost) {
      setAnnouncement('Puoi posare i fagioli solo sulle tue cartelle personali.');
      return;
    }

    if (!drawnSet.has(num)) {
      setAnnouncement(`Il numero ${num} (${SMORFIA_NAPOLETANA[num].napoletano}) non è ancora uscito dal panariello!`);
      return;
    }

    tabletopSound.playTokenPlace();
    const updatedCards = cards.map((c) => {
      if (c.id !== cardId) return c;
      const nextMarked = new Set(c.marked);
      if (nextMarked.has(num)) return c;
      nextMarked.add(num);
      return { ...c, marked: nextMarked };
    });

    setCards(updatedCards);
    const { nextPrizes, nextMsg, ended } = evaluatePrizes(
      updatedCards,
      prizes,
      `Posato fagiolo sul ${num} (${SMORFIA_NAPOLETANA[num].napoletano})`
    );
    if (isOnline) {
      void pushToOnline(drawnNumbers, updatedCards, nextPrizes, nextMsg, ended);
    }
  };

  const toggleMute = () => {
    const next = tabletopSound.toggleMute();
    setMuted(next);
  };

  const visibleCards = useMemo(() => {
    if (activePlayerFilter === 'ALL') return cards;
    return cards.filter((c) => c.playerId === activePlayerFilter);
  }, [cards, activePlayerFilter]);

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

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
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
                Tavolo Classico
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-100">
                Tombola Napoletana · Smorfia 90
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  Live {onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {players.length} Giocatori · {drawnNumbers.length}/90 Cipparielli in legno estratti · Tocca qualsiasi numero sul Tabellone
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setShowSmorfiaBook(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-950/50 border border-amber-600/50 hover:border-amber-400 text-xs font-medium text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Libro della Smorfia (1–90)</span>
          </button>

          {/* Scelta Segnaposto: Fagioli Borlotti o Gettoni Rossi */}
          <div className="flex items-center p-1 bg-stone-900 rounded-lg border border-stone-800">
            <button
              onClick={() => setMarkerStyle('BEAN')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                markerStyle === 'BEAN' ? 'bg-amber-700 text-amber-50 font-semibold' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Fagioli Secchi
            </button>
            <button
              onClick={() => setMarkerStyle('CHIP')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                markerStyle === 'CHIP' ? 'bg-red-700 text-red-50 font-semibold' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Gettoni Rossi
            </button>
          </div>

          {isHost && (
            <>
              <div className="flex items-center p-1 bg-stone-900 rounded-lg border border-stone-800">
                <button
                  onClick={() => setAutoBeanMode(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoBeanMode ? 'bg-amber-600 text-stone-950 font-semibold' : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Copertura Auto
                </button>
                <button
                  onClick={() => setAutoBeanMode(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !autoBeanMode ? 'bg-amber-600 text-stone-950 font-semibold' : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Manuale
                </button>
              </div>

              <div className="flex items-center p-1 bg-stone-900 rounded-lg border border-stone-800">
                {[1, 2, 3].map((count) => (
                  <button
                    key={count}
                    onClick={() => setCardsPerPlayer(count)}
                    className={`px-2.5 py-1.5 text-xs font-mono-num rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cardsPerPlayer === count ? 'bg-stone-700 text-amber-300 font-semibold' : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {count} {count === 1 ? 'Cartella' : 'Cartelle'}
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            onClick={toggleMute}
            className="p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni del tavolo' : 'Disattiva suoni del tavolo'}
            title={muted ? 'Attiva effetti sonori' : 'Disattiva effetti sonori'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              onClick={() => initNewMatch(cardsPerPlayer)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuova Partita</span>
            </button>
          )}
        </div>
      </div>

      {/* Extraction Stage (Feltro + Panariello di Vimini + Cippariello 3D) & Prizes Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Panariello + 3D Wooden Token + Smorfia Meaning Card */}
        <div className="lg:col-span-6 rounded-xl wood-walnut-frame p-1.5">
          <div className="h-full rounded-lg bg-baize-felt baize-stitched p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-4">
              {/* Panariello Wicker Basket + 3D Wooden Cippariello Token */}
              <div className="flex flex-col items-center gap-2 shrink-0">
                <div
                  className={`w-20 h-20 rounded-full wood-token-3d flex flex-col items-center justify-center shrink-0 transition-transform ${
                    isShaking ? 'scale-110' : 'scale-100'
                  }`}
                >
                  <span className="text-[10px] font-mono-num uppercase tracking-widest text-amber-950/75 font-bold -mb-1">
                    N°
                  </span>
                  <span className="text-3xl font-display font-extrabold font-mono-num">
                    {displayedSmorfiaNum ?? '—'}
                  </span>
                </div>
                <WickerPanarielloSvg isShaking={isShaking} />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-amber-300 font-medium">
                  <span>
                    {inspectedNumber
                      ? `Smorfia consultata · Cippariello N° ${inspectedNumber}`
                      : lastDrawn
                      ? `Ultimo Cippariello in Legno (${drawnNumbers.length} di 90)`
                      : 'Panariello di Vimini Pronto'}
                  </span>
                  {inspectedNumber && lastDrawn && inspectedNumber !== lastDrawn && (
                    <button
                      onClick={() => setInspectedNumber(null)}
                      className="text-stone-300 hover:text-amber-300 underline cursor-pointer"
                    >
                      Torna all&apos;ultimo ({lastDrawn})
                    </button>
                  )}
                </div>

                {activeSmorfia ? (
                  <>
                    <div className="text-xl sm:text-2xl font-display font-bold text-amber-100">
                      {activeSmorfia.napoletano}{' '}
                      <span className="text-sm font-sans font-normal text-stone-300">
                        ({activeSmorfia.italiano})
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-stone-200/95 leading-relaxed bg-black/25 p-3 rounded-lg border border-amber-500/20">
                      {activeSmorfia.significato}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-lg font-display font-semibold text-stone-100">
                      Scuoti il panariello per estrarre il primo numero
                    </div>
                    <p className="text-xs text-stone-300 leading-relaxed">
                      Ogni cilindretto in legno di bosso rivela il motto napoletano della Smorfia e il suo significato popolare tradizionale.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Last 8 Drawn Wooden Tokens */}
            <div className="pt-3 border-t border-emerald-900/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="text-xs text-stone-300 shrink-0 mr-1">Ultimi estratti:</span>
                {drawnNumbers.length === 0 ? (
                  <span className="text-xs text-stone-400">Panariello pieno (90 numeri)</span>
                ) : (
                  drawnNumbers.slice(-8).reverse().map((num, idx) => (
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
              <span className="text-xs text-amber-200/90 truncate max-w-full">{announcement}</span>
            </div>

            {/* Host Extraction Controls */}
            {isHost ? (
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={drawNextNumber}
                  disabled={gameOver || drawnNumbers.length >= 90}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg brass-plaque hover:brightness-110 disabled:opacity-40 font-bold text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>Scuoti Panariello ed Estrai</span>
                </button>
                <button
                  onClick={() => setAutoDrawActive((prev) => !prev)}
                  disabled={gameOver || drawnNumbers.length >= 90}
                  className={`flex items-center justify-center gap-2 px-4 py-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoDrawActive
                      ? 'bg-red-900/75 border-red-400/70 text-red-100 hover:bg-red-900'
                      : 'bg-stone-900/90 border-stone-700 text-stone-200 hover:bg-stone-800'
                  }`}
                >
                  {autoDrawActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{autoDrawActive ? 'Ferma Auto' : 'Croupier 3s'}</span>
                </button>
              </div>
            ) : (
              <div className="px-4 py-2.5 rounded-lg bg-black/35 border border-emerald-800/60 text-xs text-stone-200">
                In ascolto dal vivo del banco (<strong>{onlineRoom?.hostName}</strong>): i numeri estratti compaiono in tempo reale.
              </div>
            )}
          </div>
        </div>

        {/* Progressive Prizes Board (Ambo -> Tombola) in Walnut Frame */}
        <div className="lg:col-span-6 rounded-xl wood-walnut-frame p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-display font-semibold text-stone-100">
                Albo dei Premi (Ambo · Terna · Quaterna · Cinquina · Tombola)
              </h2>
            </div>
            <span className="brass-plaque px-2.5 py-0.5 rounded text-xs font-mono-num font-bold">
              525 Gettoni
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {prizes.map((pr) => {
              const isWon = pr.winnerName !== null;
              return (
                <div
                  key={pr.tier}
                  className={`p-3 rounded-lg border transition-all flex flex-col justify-between ${
                    isWon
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

                  <div className="mt-3 pt-2 border-t border-stone-800/80 text-xs">
                    {isWon ? (
                      <div>
                        <div className="font-semibold text-amber-300 truncate">
                          {pr.winnerName}
                        </div>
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
        </div>
      </div>

      {/* Main Split: Authentic 6-Block Neapolitan Tabellone (Left) + Players' Cartelle on Ivory Paper (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 rounded-xl wood-walnut-frame p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-semibold text-stone-100">
                Tabellone del Banco (6 Cartelle Madre)
              </h2>
              <p className="text-xs text-stone-400">
                I numeri estratti si incastonano come cipparielli in legno
              </p>
            </div>
            <span className="text-xs font-mono-num text-amber-300">
              {90 - drawnNumbers.length} nel panariello
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {TABELLONE_BLOCKS.map((block, bIdx) => (
              <div
                key={bIdx}
                className="p-2.5 rounded-lg bg-baize-felt border border-amber-900/50 space-y-1.5 shadow-inner"
              >
                {block.map((row, rIdx) => (
                  <div key={rIdx} className="grid grid-cols-5 gap-1">
                    {row.map((num) => {
                      const isDrawn = drawnSet.has(num);
                      const isLatest = lastDrawn === num;
                      const isInspected = inspectedNumber === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setInspectedNumber(num)}
                          title={`${num} · ${SMORFIA_NAPOLETANA[num].napoletano}`}
                          className={`aspect-square rounded-full text-xs font-mono-num font-bold flex items-center justify-center transition-all cursor-pointer ${
                            isLatest
                              ? 'wood-token-3d ring-2 ring-amber-200 scale-110 z-10'
                              : isDrawn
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
        </div>

        {/* Players' Cartelle Area */}
        <div className="xl:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-stone-100">
                Cartelle Tradizionali su Carta Avorio
              </h2>
              <p className="text-xs text-stone-400">
                {autoBeanMode
                  ? `I ${markerStyle === 'BEAN' ? 'fagioli borlotti' : 'gettoni rossi'} si posano automaticamente ad ogni estrazione`
                  : 'Modalità manuale: tocca i tuoi numeri estratti per posare il fagiolo'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-stone-900 rounded-lg border border-stone-800 overflow-x-auto max-w-full">
              <button
                onClick={() => setActivePlayerFilter('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePlayerFilter === 'ALL'
                    ? 'bg-stone-700 text-stone-100'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Tutte ({cards.length})
              </button>
              {players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setActivePlayerFilter(p.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activePlayerFilter === p.id
                      ? 'bg-amber-600 text-stone-950 font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {p.id === currentUid ? `${p.name} (Tu)` : p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleCards.map((card) => {
              const markedCount = card.marked.size;
              return (
                <div
                  key={card.id}
                  className="rounded-xl tombola-paper-card p-4 transition-transform"
                >
                  <div className="flex items-center justify-between pb-2 mb-3 border-b-2 border-amber-900/30">
                    <div>
                      <span className="text-sm font-display font-bold text-stone-900">
                        {card.playerName}
                      </span>
                      <span className="text-xs text-amber-900/75 ml-2 font-mono-num font-semibold">
                        Cartella #{card.id.split('-').pop()}
                      </span>
                    </div>
                    <span className="text-xs font-mono-num font-bold text-red-900">
                      {markedCount}/15 Coperti
                    </span>
                  </div>

                  <div className="grid grid-rows-3 gap-1.5 bg-amber-900/15 p-2 rounded-lg border-2 border-amber-900/40">
                    {card.grid.map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-9 gap-1">
                        {row.map((cellNum, cIdx) => {
                          if (cellNum === null) {
                            return (
                              <div
                                key={cIdx}
                                className="h-11 rounded bg-[#e5d5b5]/70 border border-amber-900/20"
                              />
                            );
                          }
                          const isMarked = card.marked.has(cellNum);
                          const isDrawnButUnmarked = !isMarked && drawnSet.has(cellNum);

                          return (
                            <button
                              key={cIdx}
                              type="button"
                              onClick={() => handleManualCellClick(card.id, cellNum)}
                              className={`h-11 rounded font-mono-num text-xs sm:text-sm font-extrabold flex items-center justify-center transition-all relative cursor-pointer ${
                                isMarked
                                  ? 'bg-[#efe2c6] text-stone-900 border-2 border-amber-900/60 shadow-inner'
                                  : isDrawnButUnmarked
                                  ? 'bg-amber-200 text-red-950 ring-2 ring-red-600 animate-pulse'
                                  : 'bg-[#fffdf9] text-stone-900 hover:bg-amber-50 border border-amber-900/35'
                              }`}
                            >
                              <span className={isMarked && markerStyle === 'CHIP' ? 'relative z-10 text-white drop-shadow' : ''}>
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
        </div>
      </div>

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
                  placeholder="Es. 90, Pulcinella, caffè, paura, fortuna..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#18231d] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="overflow-y-auto p-4 space-y-2.5 flex-1 bg-[#121a16]">
              {filteredSmorfiaList.map((entry) => {
                const extracted = drawnSet.has(entry.number);
                return (
                  <div
                    key={entry.number}
                    className={`flex items-start gap-3.5 p-3.5 rounded-lg border ${
                      extracted
                        ? 'bg-amber-950/30 border-amber-600/50'
                        : 'bg-[#18231d] border-stone-800'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-mono-num font-extrabold text-sm shrink-0 ${
                        extracted
                          ? 'wood-token-3d'
                          : 'bg-stone-800 text-amber-300'
                      }`}
                    >
                      {entry.number}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-display font-bold text-stone-100">
                          {entry.napoletano}
                        </span>
                        <span className="text-xs text-stone-400">
                          &middot; {entry.italiano}
                        </span>
                        {extracted && (
                          <span className="text-[11px] font-mono-num text-amber-400">
                            &middot; Estratto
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

      {/* Victory Modal on TOMBOLA! */}
      {gameOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl wood-walnut-frame p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 rounded-full brass-plaque flex items-center justify-center mx-auto">
              <Trophy className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-display font-bold text-amber-300">
              Tombola Completata!
            </h2>
            <p className="text-sm text-stone-200">{announcement}</p>

            <div className="rounded-lg bg-[#121a16] border border-stone-800 p-3.5 text-left space-y-2 text-xs">
              <div className="font-semibold text-stone-300 pb-1 border-b border-stone-800">
                Albo d&apos;Oro della Partita
              </div>
              {prizes.map((pr) => (
                <div key={pr.tier} className="flex items-center justify-between font-mono-num">
                  <span className="text-amber-400 font-semibold">{pr.tier}</span>
                  <span className="text-stone-200">
                    {pr.winnerName ?? '—'} (+{pr.coins})
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 pt-2">
              {isHost && (
                <button
                  onClick={() => initNewMatch(cardsPerPlayer)}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Gioca Ancora</span>
                </button>
              )}
              <button
                onClick={onBackToLobby}
                className="flex-1 py-2.5 px-4 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Menu Giochi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
