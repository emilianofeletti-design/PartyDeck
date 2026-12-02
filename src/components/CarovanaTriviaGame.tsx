import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Hourglass,
  RotateCcw,
  Trophy,
  CheckCircle2,
  XCircle,
  Compass,
  Wifi,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TablePlayer, PlayerColor } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc } from '../services/roomService';
import { computeDeterministicTriviaChoice } from '../utils/deterministicEngine';
import { MobileCollapsible } from './MobileCollapsible';

interface CarovanaTriviaGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
  onMutateGameState?: (
    mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
  ) => Promise<Record<string, unknown> | null>;
}

type TriviaCategory = 'Storia' | 'Geografia' | 'Scienze' | 'Arte' | 'Mitologia';

interface TriviaQuestion {
  id: number;
  category: TriviaCategory;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
}

const FINISH_STEP = 12;

const CATEGORY_COLORS: Record<TriviaCategory, string> = {
  Storia: 'text-amber-300 border-amber-500/50 bg-amber-950/35',
  Geografia: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/35',
  Scienze: 'text-blue-300 border-blue-500/50 bg-blue-950/35',
  Arte: 'text-rose-300 border-rose-500/50 bg-rose-950/35',
  Mitologia: 'text-purple-300 border-purple-500/50 bg-purple-950/35',
};

const PAWN_BADGE: Record<PlayerColor, string> = {
  red: 'bg-red-600 text-white',
  blue: 'bg-blue-600 text-white',
  amber: 'bg-amber-500 text-stone-950',
  emerald: 'bg-emerald-600 text-white',
  purple: 'bg-purple-600 text-white',
  cyan: 'bg-cyan-600 text-stone-950',
};

const CAMEL_HEX: Record<PlayerColor, { fill: string; stroke: string }> = {
  red: { fill: '#ef4444', stroke: '#fecaca' },
  blue: { fill: '#3b82f6', stroke: '#bfdbfe' },
  amber: { fill: '#f59e0b', stroke: '#fef3c7' },
  emerald: { fill: '#10b981', stroke: '#a7f3d0' },
  purple: { fill: '#a855f7', stroke: '#e9d5ff' },
  cyan: { fill: '#06b6d4', stroke: '#cffafe' },
};

// Coordinate delle 13 tappe (0..12) lungo il sentiero tra le dune verso l'Oasi d'Oro
const DESERT_STEP_COORDS: [number, number][] = [
  [55, 165],
  [125, 145],
  [195, 160],
  [265, 138],
  [335, 152],
  [405, 130],
  [475, 148],
  [545, 126],
  [615, 144],
  [685, 122],
  [755, 140],
  [825, 120],
  [900, 125],
];

const TRIVIA_BANK: TriviaQuestion[] = [
  // STORIA
  { id: 1, category: 'Storia', question: 'In quale anno fu proclamato il Regno d’Italia?', options: ['1848', '1861', '1870', '1918'], correctIndex: 1 },
  { id: 2, category: 'Storia', question: 'Quale imperatore romano costruì il celebre Vallo in Britannia?', options: ['Traiano', 'Augusto', 'Adriano', 'Costantino'], correctIndex: 2 },
  { id: 3, category: 'Storia', question: 'Quale repubblica marinara aveva come simbolo il Leone alato di San Marco?', options: ['Genova', 'Amalfi', 'Pisa', 'Venezia'], correctIndex: 3 },
  { id: 4, category: 'Storia', question: 'Chi inventò la stampa a caratteri mobili in Europa nel XV secolo?', options: ['Johannes Gutenberg', 'Galileo Galilei', 'Leonardo da Vinci', 'Niccolò Copernico'], correctIndex: 0 },
  { id: 5, category: 'Storia', question: 'In quale città nacque la celebre Tombola nel 1734 sotto Carlo di Borbone?', options: ['Palermo', 'Roma', 'Napoli', 'Firenze'], correctIndex: 2 },
  { id: 6, category: 'Storia', question: 'Quale esploratore veneziano dettò il resoconto dei suoi viaggi nel "Milione"?', options: ['Amerigo Vespucci', 'Marco Polo', 'Cristoforo Colombo', 'Giovanni Caboto'], correctIndex: 1 },
  { id: 7, category: 'Storia', question: 'In che anno cadde il Muro di Berlino?', options: ['1985', '1989', '1991', '1993'], correctIndex: 1 },
  { id: 8, category: 'Storia', question: 'Quale celebre regina governò l’Egitto tolemaico al tempo di Giulio Cesare?', options: ['Nefertiti', 'Hatshepsut', 'Cleopatra VII', 'Isis'], correctIndex: 2 },

  // GEOGRAFIA
  { id: 9, category: 'Geografia', question: 'Qual è il fiume più lungo d’Italia?', options: ['Tevere', 'Adige', 'Po', 'Arno'], correctIndex: 2 },
  { id: 10, category: 'Geografia', question: 'Qual è la capitale dell’Australia?', options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], correctIndex: 2 },
  { id: 11, category: 'Geografia', question: 'Quale stretto separa la Sicilia dalla Calabria?', options: ['Stretto di Otranto', 'Stretto di Messina', 'Stretto di Bonifacio', 'Stretto di Gibilterra'], correctIndex: 1 },
  { id: 12, category: 'Geografia', question: 'Qual è il lago più esteso d’Italia?', options: ['Lago Maggiore', 'Lago di Como', 'Lago Trasimeno', 'Lago di Garda'], correctIndex: 3 },
  { id: 13, category: 'Geografia', question: 'Quale catena montuosa separa l’Europa dall’Asia?', options: ['Carpazi', 'Monti Urali', 'Pirenei', 'Appennini'], correctIndex: 1 },
  { id: 14, category: 'Geografia', question: 'In quale continente si trova il deserto di Atacama?', options: ['Africa', 'Asia', 'America del Sud', 'Oceania'], correctIndex: 2 },
  { id: 15, category: 'Geografia', question: 'Quale Paese europeo ha il maggior numero di isole nel proprio territorio?', options: ['Grecia', 'Svezia', 'Croazia', 'Italia'], correctIndex: 1 },
  { id: 16, category: 'Geografia', question: 'Quale città è soprannominata "La Superba"?', options: ['Bologna', 'Genova', 'Torino', 'Trieste'], correctIndex: 1 },

  // SCIENZE
  { id: 17, category: 'Scienze', question: 'Qual è il simbolo chimico dell’oro nella tavola periodica?', options: ['Ag', 'Or', 'Au', 'Fe'], correctIndex: 2 },
  { id: 18, category: 'Scienze', question: 'Qual è il pianeta più grande del Sistema Solare?', options: ['Saturno', 'Giove', 'Nettuno', 'Urano'], correctIndex: 1 },
  { id: 19, category: 'Scienze', question: 'Quanti cromosomi possiede normalmente una cellula somatica umana?', options: ['23', '44', '46', '48'], correctIndex: 2 },
  { id: 20, category: 'Scienze', question: 'Quale gas costituisce circa il 78% dell’atmosfera terrestre?', options: ['Ossigeno', 'Anidride carbonica', 'Azoto', 'Argon'], correctIndex: 2 },
  { id: 21, category: 'Scienze', question: 'Chi scoprì la penicillina nel 1928?', options: ['Louis Pasteur', 'Alexander Fleming', 'Marie Curie', 'Gregor Mendel'], correctIndex: 1 },
  { id: 22, category: 'Scienze', question: 'Qual è l’unità di misura della resistenza elettrica nel Sistema Internazionale?', options: ['Volt', 'Ampere', 'Watt', 'Ohm'], correctIndex: 3 },
  { id: 23, category: 'Scienze', question: 'Quale osso è il più lungo del corpo umano?', options: ['Tibia', 'Omero', 'Femore', 'Radio'], correctIndex: 2 },
  { id: 24, category: 'Scienze', question: 'A quale velocità viaggia approssimativamente la luce nel vuoto?', options: ['300.000 km/s', '150.000 km/s', '30.000 km/s', '1.000.000 km/s'], correctIndex: 0 },

  // ARTE & CINEMA
  { id: 25, category: 'Arte', question: 'Chi ha dipinto "La Nascita di Venere" conservata agli Uffizi?', options: ['Raffaello', 'Sandro Botticelli', 'Tiziano', 'Caravaggio'], correctIndex: 1 },
  { id: 26, category: 'Arte', question: 'Quale regista italiano ha diretto "La Dolce Vita" e "8½"?', options: ['Luchino Visconti', 'Vittorio De Sica', 'Federico Fellini', 'Sergio Leone'], correctIndex: 2 },
  { id: 27, category: 'Arte', question: 'Chi ha composto le "Quattro Stagioni"?', options: ['Giuseppe Verdi', 'Antonio Vivaldi', 'Gioachino Rossini', 'Giacomo Puccini'], correctIndex: 1 },
  { id: 28, category: 'Arte', question: 'In quale museo di Parigi è esposta la Gioconda di Leonardo da Vinci?', options: ['Museo d’Orsay', 'Centre Pompidou', 'Museo del Louvre', 'Museo Rodin'], correctIndex: 2 },
  { id: 29, category: 'Arte', question: 'Chi ha scolpito il celebre "David" in marmo a Firenze?', options: ['Donatello', 'Gian Lorenzo Bernini', 'Michelangelo Buonarroti', 'Antonio Canova'], correctIndex: 2 },
  { id: 30, category: 'Arte', question: 'Quale movimento artistico è associato a Salvador Dalí e René Magritte?', options: ['Cubismo', 'Surrealismo', 'Futurismo', 'Impressionismo'], correctIndex: 1 },

  // MITOLOGIA
  { id: 31, category: 'Mitologia', question: 'Chi era il dio greco del mare e dei terremoti?', options: ['Ade', 'Poseidone', 'Apollo', 'Ares'], correctIndex: 1 },
  { id: 32, category: 'Mitologia', question: 'Quale eroe greco affrontò il Minotauro nel Labirinto di Creta?', options: ['Perseo', 'Teseo', 'Ulisse', 'Achille'], correctIndex: 1 },
  { id: 33, category: 'Mitologia', question: 'Come si chiama il martello del dio norreno Thor?', options: ['Gungnir', 'Mjölnir', 'Excalibur', 'Stormbreaker'], correctIndex: 1 },
  { id: 34, category: 'Mitologia', question: 'Quale dea romana corrisponde alla greca Atena?', options: ['Giunone', 'Venere', 'Minerva', 'Diana'], correctIndex: 2 },
  { id: 35, category: 'Mitologia', question: 'Quale creatura mitologica rinasce dalle proprie ceneri?', options: ['Grifone', 'Fenice', 'Chimera', 'Idra'], correctIndex: 1 },
  { id: 36, category: 'Mitologia', question: 'Chi accompagnò Dante Alighieri attraverso l’Inferno e il Purgatorio?', options: ['Omero', 'Virgilio', 'Ovidio', 'Cicerone'], correctIndex: 1 },
];

export const CarovanaTriviaGame: React.FC<CarovanaTriviaGameProps> = ({
  players: rawPlayers,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  onPushGameState,
  onMutateGameState,
}) => {
  const isOnline = Boolean(onlineRoom && (onPushGameState || onMutateGameState));
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  // Regola 1 Telefono = 1 Singolo Giocatore Umano:
  // In modalità locale solo il proprietario del telefono è umano, tutti gli altri sono Automa CPU.
  const myPhonePlayerId = useMemo(() => {
    if (isOnline && currentUid) return currentUid;
    const firstHuman = rawPlayers.find((p) => !p.isBot);
    return firstHuman?.id ?? rawPlayers[0]?.id ?? null;
  }, [isOnline, currentUid, rawPlayers]);

  const players = useMemo<TablePlayer[]>(() => {
    if (isOnline) return rawPlayers;
    return rawPlayers.map((p) => ({
      ...p,
      isBot: p.id === myPhonePlayerId ? false : true,
    }));
  }, [isOnline, rawPlayers, myPhonePlayerId]);

  const [positions, setPositions] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    players.forEach((p) => (init[p.id] = 0));
    return init;
  });
  const [turnIdx, setTurnIdx] = useState<number>(0);
  const [usedQuestionIds, setUsedQuestionIds] = useState<number[]>([]);
  const [activeQuestionId, setActiveQuestionId] = useState<number>(TRIVIA_BANK[0].id);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(20);
  const [feedback, setFeedback] = useState<string>('');
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const currentPlayer = players[turnIdx % players.length] || players[0];
  // Strictly true ONLY when it is this phone owner's personal turn
  const isMyTurn = Boolean(currentPlayer && currentPlayer.id === myPhonePlayerId);
  const canExecuteTurn = Boolean(isMyTurn || (currentPlayer?.isBot && isHost));

  const activeQuestion = useMemo(
    () => TRIVIA_BANK.find((q) => q.id === activeQuestionId) || TRIVIA_BANK[0],
    [activeQuestionId]
  );

  const pickNextQuestion = useCallback((used: number[]): TriviaQuestion => {
    const remaining = TRIVIA_BANK.filter((q) => !used.includes(q.id));
    const pool = remaining.length > 0 ? remaining : TRIVIA_BANK;
    return pool[Math.floor(Math.random() * pool.length)];
  }, []);

  const myPlayer = useMemo(
    () => (myPhonePlayerId ? players.find((p) => p.id === myPhonePlayerId) || null : null),
    [players, myPhonePlayerId]
  );

  const pushState = useCallback(
    async (
      nextPos: Record<string, number>,
      nextTurnIdx: number,
      nextUsed: number[],
      nextQId: number,
      nextSelected: number | null,
      nextFeedback: string,
      nextWinnerId: string | null
    ) => {
      if (!isOnline) return;
      const payload: Record<string, unknown> = {
        kind: 'CAROVANA_TRIVIA',
        positions: nextPos,
        turnIdx: nextTurnIdx,
        usedQuestionIds: nextUsed,
        activeQuestionId: nextQId,
        selectedOption: nextSelected,
        feedback: nextFeedback,
        winnerId: nextWinnerId,
      };
      if (onMutateGameState) {
        await onMutateGameState(() => payload);
      } else if (onPushGameState) {
        await onPushGameState(payload);
      }
    },
    [isOnline, onMutateGameState, onPushGameState]
  );

  // Sync from Firestore
  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as {
      kind?: string;
      positions?: Record<string, number>;
      turnIdx?: number;
      usedQuestionIds?: number[];
      activeQuestionId?: number;
      selectedOption?: number | null;
      feedback?: string;
      winnerId?: string | null;
    };
    if (gs.kind !== 'CAROVANA_TRIVIA') return;
    if (gs.positions) setPositions(gs.positions);
    if (typeof gs.turnIdx === 'number') setTurnIdx(gs.turnIdx);
    if (Array.isArray(gs.usedQuestionIds)) setUsedQuestionIds(gs.usedQuestionIds);
    if (typeof gs.activeQuestionId === 'number') {
      if (gs.activeQuestionId !== activeQuestionId) setTimeLeft(20);
      setActiveQuestionId(gs.activeQuestionId);
    }
    if (gs.selectedOption !== undefined) setSelectedOption(gs.selectedOption);
    if (typeof gs.feedback === 'string') setFeedback(gs.feedback);
    if (gs.winnerId !== undefined) setWinnerId(gs.winnerId);
  }, [isOnline, onlineRoom?.gameState, activeQuestionId]);

  const initMatch = useCallback(() => {
    const initPos: Record<string, number> = {};
    players.forEach((p) => (initPos[p.id] = 0));
    const firstQ = pickNextQuestion([]);
    const startTurn = players.length > 0 ? Math.floor(Math.random() * players.length) : 0;
    setPositions(initPos);
    setTurnIdx(startTurn);
    setUsedQuestionIds([firstQ.id]);
    setActiveQuestionId(firstQ.id);
    setSelectedOption(null);
    setTimeLeft(20);
    setFeedback('');
    setWinnerId(null);
    if (isOnline && isHost) {
      void pushState(initPos, startTurn, [firstQ.id], firstQ.id, null, '', null);
    }
  }, [players, pickNextQuestion, isOnline, isHost, pushState]);

  useEffect(() => {
    if (isOnline) {
      const gs = onlineRoom?.gameState as { kind?: string } | undefined;
      if (gs?.kind !== 'CAROVANA_TRIVIA' && isHost) {
        initMatch();
      }
    } else {
      initMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, isHost]);

  const submitAnswer = useCallback(
    (optionIdx: number) => {
      if (selectedOption !== null || winnerId || !canExecuteTurn) return;
      const isCorrect = optionIdx === activeQuestion.correctIndex;
      const stepGain = isCorrect ? 2 : 0;
      const nextPos = {
        ...positions,
        [currentPlayer.id]: Math.min(FINISH_STEP, (positions[currentPlayer.id] || 0) + stepGain),
      };

      if (isCorrect) {
        tabletopSound.playBellChime();
      } else {
        tabletopSound.playTokenPlace();
      }

      const reachedFinish = nextPos[currentPlayer.id] >= FINISH_STEP;
      const nextWin = reachedFinish ? currentPlayer.id : null;
      const msg = isCorrect
        ? `Esatto! La carovana di ${currentPlayer.name} avanza di +2 tappe tra le dune verso l'Oasi.`
        : optionIdx === -1
        ? `Tempo scaduto! La risposta corretta era "${activeQuestion.options[activeQuestion.correctIndex]}".`
        : `Risposta errata! La risposta corretta era "${activeQuestion.options[activeQuestion.correctIndex]}".`;

      setSelectedOption(optionIdx);
      setPositions(nextPos);
      setFeedback(msg);

      if (reachedFinish) {
        tabletopSound.playPrizeFanfare();
        setWinnerId(currentPlayer.id);
        onRecordWin(currentPlayer.id);
      }

      if (isOnline) {
        void pushState(
          nextPos,
          turnIdx,
          usedQuestionIds,
          activeQuestionId,
          optionIdx,
          msg,
          nextWin
        );
      }
    },
    [
      selectedOption,
      winnerId,
      canExecuteTurn,
      activeQuestion,
      positions,
      currentPlayer,
      onRecordWin,
      isOnline,
      pushState,
      turnIdx,
      usedQuestionIds,
      activeQuestionId,
    ]
  );

  const advanceTurn = useCallback(() => {
    if (winnerId) return;
    tabletopSound.playCardFlip();
    const nextTurn = (turnIdx + 1) % players.length;
    const nextQ = pickNextQuestion(usedQuestionIds);
    const nextUsed =
      usedQuestionIds.length >= TRIVIA_BANK.length - 1
        ? [nextQ.id]
        : [...usedQuestionIds, nextQ.id];

    setTurnIdx(nextTurn);
    setUsedQuestionIds(nextUsed);
    setActiveQuestionId(nextQ.id);
    setSelectedOption(null);
    setTimeLeft(20);
    setFeedback('');

    if (isOnline) {
      void pushState(positions, nextTurn, nextUsed, nextQ.id, null, '', null);
    }
  }, [winnerId, turnIdx, players.length, pickNextQuestion, usedQuestionIds, isOnline, pushState, positions]);

  // Sand hourglass timer
  useEffect(() => {
    if (selectedOption !== null || winnerId || !isMyTurn) return;
    if (timeLeft <= 0) {
      submitAnswer(-1);
      return;
    }
    const timer = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [timeLeft, selectedOption, winnerId, isMyTurn, submitAnswer]);

  // Motore Deterministico Automa CPU (Hash Aritmetico Locale, Zero AI — solo Host in online)
  useEffect(() => {
    if (!currentPlayer?.isBot || winnerId || (isOnline && !isHost)) return;
    if (selectedOption === null) {
      const t = setTimeout(() => {
        const pick = computeDeterministicTriviaChoice(
          activeQuestion.id,
          activeQuestion.correctIndex,
          currentPlayer.id,
          turnIdx
        );
        submitAnswer(pick);
      }, 1100);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => {
        advanceTurn();
      }, 1300);
      return () => clearTimeout(t);
    }
  }, [currentPlayer, winnerId, isOnline, isHost, selectedOption, activeQuestion, turnIdx, submitAnswer, advanceTurn]);

  const winnerPlayer = players.find((p) => p.id === winnerId);

  return (
    <div className="max-w-[1260px] mx-auto px-2 sm:px-6 py-2 sm:py-6 space-y-2.5 sm:space-y-6">
      {/* Top Game HUD */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 pb-2.5 sm:pb-4 border-b border-stone-800">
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
              <span className="hidden md:inline-block brass-plaque px-2.5 py-0.5 rounded text-[11px] font-mono-num font-bold tracking-wider uppercase shrink-0">
                Pista delle Dune
              </span>
              <h1 className="text-base sm:text-2xl font-display font-bold text-stone-100 truncate">
                Carovana Trivia
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono-num text-emerald-400 shrink-0">
                  <Wifi className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">Live </span>{onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="hidden sm:block text-xs text-stone-400 mt-0.5">
              5 Materie · Clessidra in Ottone 20s · Pista Illustrata del Deserto fino alla Tappa {FINISH_STEP} (Oasi d&apos;Oro)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni' : 'Disattiva suoni'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              onClick={initMatch}
              className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
              aria-label="Nuova Spedizione"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nuova Spedizione</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Phone Personal Identity & Turn Status Bar (1 Giocatore per Telefono) */}
      {myPlayer && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs ${
            isMyTurn && !winnerId
              ? 'bg-emerald-950/45 border-emerald-500/70 text-emerald-100'
              : 'bg-[#161c18] border-stone-800 text-stone-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="hidden sm:inline text-[11px] text-stone-400">Questo Telefono:</span>
            <span className={`px-2 py-0.5 rounded font-semibold ${PAWN_BADGE[myPlayer.color]}`}>
              {myPlayer.name}
            </span>
            <span className="font-mono-num text-amber-300 font-semibold">
              Tappa {positions[myPlayer.id] || 0}/{FINISH_STEP}
            </span>
          </div>
          <div className="font-mono-num font-bold text-[11px] sm:text-xs">
            {winnerPlayer
              ? `Vince ${winnerPlayer.name}`
              : isMyTurn
              ? 'TUO TURNO · RISPONDI'
              : `Turno di ${currentPlayer?.name}${currentPlayer?.isBot ? ' (CPU)' : ''}`}
          </div>
        </div>
      )}

      {/* Illustrated Desert Caravan Track Panorama (Expandable on mobile so Question & Answers sit above the fold) */}
      <MobileCollapsible
        title={`Sentiero verso l'Oasi (${FINISH_STEP} Tappe)`}
        summary={players
          .map((p) => `${p.name.slice(0, 8)} ${positions[p.id] || 0}/${FINISH_STEP}`)
          .join(' · ')}
        icon={<Compass className="w-4 h-4 text-amber-400" />}
        rightSlot={
          <span className="brass-plaque px-2 sm:px-2.5 py-0.5 rounded text-[10px] sm:text-xs font-mono-num font-bold shrink-0">
            Esatta = +2
          </span>
        }
        defaultOpen={false}
        alwaysOpenOn="lg"
        className="rounded-xl wood-walnut-frame"
        bodyClassName="px-3 pb-3 sm:px-5 sm:pb-5 space-y-3 sm:space-y-4"
      >

        {/* SVG Illustrated Desert Dunes & Caravan Board */}
        <div className="w-full overflow-x-auto touch-pan-scroll rounded-lg border border-amber-500/30 shadow-inner">
          <svg
            viewBox="0 0 960 220"
            className="w-full h-auto min-w-[520px] sm:min-w-[660px] select-none"
            role="img"
            aria-label="Pista Illustrata del Deserto con Carovane e Oasi d'Oro"
          >
            <defs>
              <linearGradient id="desertSunsetSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#161224" />
                <stop offset="55%" stopColor="#3b202c" />
                <stop offset="100%" stopColor="#7c3f23" />
              </linearGradient>
              <linearGradient id="duneBackGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8c5327" />
                <stop offset="100%" stopColor="#5e3414" />
              </linearGradient>
              <linearGradient id="duneFrontGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#b87333" />
                <stop offset="100%" stopColor="#4a270d" />
              </linearGradient>
            </defs>

            {/* Cielo Crepuscolare del Deserto */}
            <rect x="0" y="0" width="960" height="220" fill="url(#desertSunsetSky)" />

            {/* Stelle e Falce di Luna */}
            <circle cx="120" cy="34" r="1.4" fill="#fef3c7" opacity="0.8" />
            <circle cx="280" cy="24" r="1.2" fill="#fef3c7" opacity="0.6" />
            <circle cx="460" cy="38" r="1.5" fill="#fef3c7" opacity="0.7" />
            <circle cx="640" cy="22" r="1.3" fill="#fef3c7" opacity="0.8" />
            <circle cx="790" cy="34" r="1.5" fill="#fef3c7" opacity="0.7" />
            <path d="M80 22 A14 14 0 1 0 94 42 A11 11 0 1 1 80 22 Z" fill="#fde68a" opacity="0.85" />

            {/* Dune Posteriori */}
            <path
              d="M0 130 Q160 80 340 120 T700 105 T960 125 L960 220 L0 220 Z"
              fill="url(#duneBackGrad)"
            />

            {/* Dune Anteriori */}
            <path
              d="M0 155 Q230 115 470 150 T960 135 L960 220 L0 220 Z"
              fill="url(#duneFrontGrad)"
            />

            {/* Oasi d'Oro (Tappa 12) con Laghetto e Palme */}
            <g transform="translate(900, 125)">
              <ellipse cx="0" cy="6" rx="36" ry="15" fill="#0284c7" stroke="#fde68a" strokeWidth="2" />
              <ellipse cx="-4" cy="4" rx="22" ry="8" fill="#38bdf8" opacity="0.65" />
              {/* Palma Sinistra */}
              <path d="M-22 4 Q-26 -18 -18 -34" stroke="#78350f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
              <path d="M-18 -34 Q-34 -36 -38 -26" stroke="#10b981" strokeWidth="2.8" fill="none" strokeLinecap="round" />
              <path d="M-18 -34 Q-24 -46 -10 -44" stroke="#34d399" strokeWidth="2.8" fill="none" strokeLinecap="round" />
              <path d="M-18 -34 Q-4 -38 0 -28" stroke="#10b981" strokeWidth="2.8" fill="none" strokeLinecap="round" />
              <text x="0" y="34" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="800">
                OASI D&apos;ORO
              </text>
            </g>

            {/* Tracciato Tratteggiato della Carovana */}
            <polyline
              points={DESERT_STEP_COORDS.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="none"
              stroke="#fde68a"
              strokeWidth="2.5"
              strokeDasharray="6 5"
              opacity="0.7"
            />

            {/* 13 Pietre Miliari (Tappe 0..12) */}
            {DESERT_STEP_COORDS.map(([cx, cy], stepIdx) => {
              const isFinish = stepIdx === FINISH_STEP;
              return (
                <g key={stepIdx} transform={`translate(${cx}, ${cy})`}>
                  <circle
                    r={isFinish ? 15 : 12}
                    fill={isFinish ? '#f59e0b' : '#291d14'}
                    stroke="#fde68a"
                    strokeWidth={isFinish ? '2.5' : '1.5'}
                  />
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fill={isFinish ? '#1c1917' : '#fef3c7'}
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {stepIdx}
                  </text>
                </g>
              );
            })}

            {/* Miniature Cammello / Carovana per ciascun Giocatore */}
            {players.map((p, pIdx) => {
              const step = Math.min(FINISH_STEP, positions[p.id] || 0);
              const [baseX, baseY] = DESERT_STEP_COORDS[step];
              const offsetX = (pIdx - (players.length - 1) / 2) * 14;
              const offsetY = -24 - (pIdx % 2) * 14;
              const cStyle = CAMEL_HEX[p.color] || CAMEL_HEX.amber;

              return (
                <g
                  key={p.id}
                  transform={`translate(${baseX + offsetX}, ${baseY + offsetY})`}
                  className="transition-all duration-500"
                >
                  {/* Sagoma Cammello della Carovana */}
                  <g transform="translate(-14, -14)">
                    <ellipse cx="14" cy="24" rx="11" ry="3" fill="rgba(0,0,0,0.45)" />
                    <path
                      d="M5 18 L5 23 M10 18 L10 23 M18 18 L18 23 M22 18 L22 23"
                      stroke={cStyle.stroke}
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    {/* Corpo e Gobba */}
                    <path
                      d="M4 16 C4 9, 10 6, 14 11 C17 6, 22 10, 22 16 L24 10 C25 7, 27 7, 28 9 L26 17 Z"
                      fill={cStyle.fill}
                      stroke={cStyle.stroke}
                      strokeWidth="1.2"
                    />
                  </g>
                  <rect
                    x="-24"
                    y="10"
                    width="48"
                    height="14"
                    rx="4"
                    fill="rgba(18, 13, 9, 0.85)"
                    stroke={cStyle.fill}
                    strokeWidth="1"
                  />
                  <text
                    x="0"
                    y="20"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    {p.name.slice(0, 8)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Compact Progress Bars per Player */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 pt-0.5">
          {players.map((p, idx) => {
            const step = positions[p.id] || 0;
            const active = idx === turnIdx % players.length;

            return (
              <div
                key={p.id}
                className={`p-2 sm:p-2.5 rounded-lg border text-xs flex items-center justify-between gap-1.5 ${
                  active && !winnerId
                    ? 'bg-baize-felt border-amber-400/80'
                    : 'bg-[#14100d]/85 border-stone-800'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`px-1.5 sm:px-2 py-0.5 rounded font-semibold truncate text-[11px] sm:text-xs ${PAWN_BADGE[p.color]}`}>
                    {p.name}
                  </span>
                </div>
                <span className="font-mono-num font-bold text-amber-300 shrink-0 text-[11px] sm:text-xs">
                  {step}/{FINISH_STEP}
                </span>
              </div>
            );
          })}
        </div>
      </MobileCollapsible>

      {/* Active Question Parchment Card */}
      <div className="rounded-2xl wood-walnut-frame p-4 sm:p-8 space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <span
              className={`px-2.5 sm:px-3 py-1 rounded-md border text-[11px] sm:text-xs font-semibold shrink-0 ${
                CATEGORY_COLORS[activeQuestion.category]
              }`}
            >
              {activeQuestion.category}
            </span>
            <span className="text-xs text-stone-300 truncate">
              <strong className="text-amber-300">{currentPlayer?.name}</strong>
              {currentPlayer?.isBot ? ' (CPU)' : ''}
            </span>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg border text-sm sm:text-base font-mono-num font-bold shrink-0 ${
              timeLeft <= 6
                ? 'bg-red-950/60 border-red-500 text-red-300 animate-pulse'
                : 'bg-[#14100d] border-amber-500/40 text-amber-300'
            }`}
          >
            <Hourglass className="w-4 h-4" />
            <span>{timeLeft}s</span>
          </div>
        </div>

        <div className="p-3.5 sm:p-5 rounded-xl parchment-surface">
          <h2
            className="text-lg sm:text-2xl font-display font-bold text-stone-100 leading-snug"
            style={{ textWrap: 'balance' }}
          >
            {activeQuestion.question}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {activeQuestion.options.map((opt, idx) => {
            const isChosen = selectedOption === idx;
            const isCorrect = idx === activeQuestion.correctIndex;
            let btnClass =
              'parchment-surface hover:border-amber-400 text-stone-100';

            if (selectedOption !== null) {
              if (isCorrect) {
                btnClass = 'bg-emerald-950/75 border-2 border-emerald-400 text-emerald-100 shadow-lg';
              } else if (isChosen) {
                btnClass = 'bg-red-950/75 border-2 border-red-400 text-red-100';
              } else {
                btnClass = 'bg-[#14100d]/60 border-stone-800 text-stone-500';
              }
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={selectedOption !== null || !isMyTurn || Boolean(winnerId)}
                onClick={() => submitAnswer(idx)}
                className={`min-h-[52px] p-3.5 sm:p-4 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-3 transition-all active:scale-[0.98] cursor-pointer disabled:cursor-default ${btnClass}`}
              >
                <span>
                  <span className="font-mono-num font-bold text-amber-400 mr-2">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  {opt}
                </span>
                {selectedOption !== null && isCorrect && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                {selectedOption !== null && isChosen && !isCorrect && (
                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {!isMyTurn && selectedOption === null && (
          <p className="text-xs text-stone-400">
            In attesa che <strong>{currentPlayer?.name}</strong> risponda dal proprio telefono...
          </p>
        )}

        {feedback && !winnerId && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 pt-3 sm:pt-4 border-t border-stone-800">
            <p className="text-xs sm:text-sm text-amber-200 font-medium">{feedback}</p>
            {(isMyTurn || isHost) && !currentPlayer?.isBot && (
              <button
                onClick={advanceTurn}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-lg brass-plaque font-bold text-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                Prossima Domanda &rarr;
              </button>
            )}
          </div>
        )}
      </div>

      {/* Victory Modal */}
      {winnerPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl wood-walnut-frame p-6 text-center space-y-4 shadow-2xl">
            <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
            <h2 className="text-2xl font-display font-bold text-amber-300">
              {winnerPlayer.name} conquista l&apos;Oasi d&apos;Oro!
            </h2>
            <p className="text-sm text-stone-300">
              La carovana di {winnerPlayer.name} ha attraversato per prima le 12 tappe del deserto rispondendo con prontezza ai quesiti culturali.
            </p>
            <div className="flex items-center gap-3 pt-2">
              {isHost && (
                <button
                  onClick={initMatch}
                  className="flex-1 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
                >
                  Nuova Spedizione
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
