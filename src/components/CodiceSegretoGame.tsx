import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  RotateCcw,
  Send,
  SkipForward,
  Trophy,
  Skull,
  ShieldAlert,
  Wifi,
  Cpu,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc } from '../services/roomService';
import { computeDeterministicSpymasterClue } from '../utils/deterministicEngine';

interface CodiceSegretoGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
}

type CardRole = 'RED' | 'BLUE' | 'NEUTRAL' | 'ASSASSIN';
type TeamSide = 'RED' | 'BLUE';

interface WordCard {
  word: string;
  role: CardRole;
  revealed: boolean;
}

interface ClueEntry {
  team: TeamSide;
  word: string;
  count: number;
  by: string;
}

const ITALIAN_WORD_BANK = [
  'VENEZIA', 'OMBRA', 'BUSSOLA', 'CHIARO', 'CORONA', 'PONTILE', 'STELLA', 'VULCANO',
  'MISTERO', 'FARFALLA', 'ANELLO', 'PIAZZA', 'NOTTE', 'TESORO', 'TORRE', 'OROLOGIO',
  'VELA', 'FIUME', 'CARTA', 'SPADA', 'PIANO', 'SPECCHIO', 'DRAGO', 'CHIAVE', 'VENTO',
  'SCUDO', 'LUNA', 'TAVOLO', 'CAFFÈ', 'TEATRO', 'PITTORE', 'TRENO', 'ISOLA', 'PONTE',
  'FUOCO', 'NEVE', 'SOGNO', 'CODICE', 'MASCHERA', 'PERLA', 'SCACCHI', 'BOSCO', 'MARTE',
  'LIBRO', 'AQUILA', 'DIAMANTE', 'TEMPO', 'PORTA', 'SEGRETO', 'ROSA', 'SABBIA', 'OCEANO',
  'FARO', 'MONETA', 'CORDA', 'PIETRA', 'NUVOLA', 'BARCHE', 'GIARDINO', 'CAMPANA', 'ORO',
  'ARGENTO', 'VIAGGIO', 'MAPPA', 'LANTERNA', 'CRISTALLO', 'SORGENTE', 'CASTELLO', 'GONDOLA',
  'VINO', 'MUSICA', 'VIOLINO', 'SCALA', 'CIMITERO', 'CLESSIDRA', 'BANCHIERE', 'SPIA',
  'RAGNO', 'TIGRE', 'BALENA', 'ALBERO', 'SEME', 'FRUTTO', 'PIOGGIA', 'TUONO', 'ARCO',
  'FRECCIA', 'CAVALLO', 'RE', 'REGINA', 'ALFIERE', 'ZAINO', 'TENDA', 'BUSSOLOTTO', 'DADO',
  'VETRO', 'FERRO', 'RAME', 'MARMO', 'PIUMA', 'INCHIOSTRO', 'SIGILLO', 'LETTERA', 'TAPPETO',
];

function createFreshBoard(): WordCard[] {
  const shuffledWords = [...ITALIAN_WORD_BANK]
    .sort(() => Math.random() - 0.5)
    .slice(0, 25);

  const roles: CardRole[] = ([
    ...Array<CardRole>(9).fill('RED'),
    ...Array<CardRole>(8).fill('BLUE'),
    ...Array<CardRole>(7).fill('NEUTRAL'),
    'ASSASSIN' as CardRole,
  ] as CardRole[]).sort(() => Math.random() - 0.5);

  return shuffledWords.map((word, idx) => ({
    word,
    role: roles[idx],
    revealed: false,
  }));
}

export const CodiceSegretoGame: React.FC<CodiceSegretoGameProps> = ({
  players,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  onPushGameState,
}) => {
  const isOnline = Boolean(onlineRoom && onPushGameState);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  const [board, setBoard] = useState<WordCard[]>(() => createFreshBoard());
  const [activeTeam, setActiveTeam] = useState<TeamSide>('RED');
  const [isSpymasterView, setIsSpymasterView] = useState<boolean>(false);
  const [confirmSpymasterModal, setConfirmSpymasterModal] = useState<boolean>(false);
  const [clueWord, setClueWord] = useState<string>('');
  const [clueNumber, setClueNumber] = useState<number>(2);
  const [clues, setClues] = useState<ClueEntry[]>([]);
  const [winnerTeam, setWinnerTeam] = useState<TeamSide | null>(null);
  const [winReason, setWinReason] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [statusMessage, setStatusMessage] = useState<string>(
    'Turno Squadra Rossa: il Capospia fornisce un indizio di una parola + numero.'
  );

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const { redTeam, blueTeam } = useMemo(() => {
    const red: TablePlayer[] = [];
    const blue: TablePlayer[] = [];
    players.forEach((p, idx) => {
      if (idx % 2 === 0) red.push(p);
      else blue.push(p);
    });
    return { redTeam: red, blueTeam: blue };
  }, [players]);

  const pushState = useCallback(
    async (
      nextBoard: WordCard[],
      nextTeam: TeamSide,
      nextClues: ClueEntry[],
      nextWinner: TeamSide | null,
      nextReason: string,
      nextStatus: string
    ) => {
      if (!isOnline || !onPushGameState) return;
      await onPushGameState({
        kind: 'CODICE_SEGRETO',
        board: nextBoard,
        activeTeam: nextTeam,
        clues: nextClues,
        winnerTeam: nextWinner,
        winReason: nextReason,
        statusMessage: nextStatus,
      });
    },
    [isOnline, onPushGameState]
  );

  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as {
      kind?: string;
      board?: WordCard[];
      activeTeam?: TeamSide;
      clues?: ClueEntry[];
      winnerTeam?: TeamSide | null;
      winReason?: string;
      statusMessage?: string;
    };
    if (gs.kind !== 'CODICE_SEGRETO') return;
    if (Array.isArray(gs.board)) setBoard(gs.board);
    if (gs.activeTeam) setActiveTeam(gs.activeTeam);
    if (Array.isArray(gs.clues)) setClues(gs.clues);
    if (gs.winnerTeam !== undefined) setWinnerTeam(gs.winnerTeam);
    if (typeof gs.winReason === 'string') setWinReason(gs.winReason);
    if (typeof gs.statusMessage === 'string') setStatusMessage(gs.statusMessage);
  }, [isOnline, onlineRoom?.gameState]);

  const resetGame = useCallback(() => {
    const fresh = createFreshBoard();
    const msg = 'Nuovi 25 fascicoli top-secret disposti sul panno verde. Inizia la Squadra Rossa (9 agenti).';
    tabletopSound.playCardFlip();
    setBoard(fresh);
    setActiveTeam('RED');
    setClues([]);
    setWinnerTeam(null);
    setWinReason('');
    setStatusMessage(msg);
    setIsSpymasterView(false);
    if (isOnline) {
      void pushState(fresh, 'RED', [], null, '', msg);
    }
  }, [isOnline, pushState]);

  useEffect(() => {
    if (isOnline && isHost) {
      const gs = onlineRoom?.gameState as { kind?: string } | undefined;
      if (gs?.kind !== 'CODICE_SEGRETO') {
        resetGame();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, isHost]);

  const redRemaining = useMemo(
    () => board.filter((c) => c.role === 'RED' && !c.revealed).length,
    [board]
  );
  const blueRemaining = useMemo(
    () => board.filter((c) => c.role === 'BLUE' && !c.revealed).length,
    [board]
  );

  const handleSubmitClue = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = clueWord.trim().toUpperCase().split(/\s+/)[0];
    if (!cleaned || winnerTeam) return;

    tabletopSound.playTokenPlace();
    const currentPlayer = players.find((p) => p.id === currentUid);
    const entry: ClueEntry = {
      team: activeTeam,
      word: cleaned,
      count: clueNumber,
      by: currentPlayer?.name || (activeTeam === 'RED' ? 'Capospia Rosso' : 'Capospia Blu'),
    };
    const nextClues = [entry, ...clues].slice(0, 12);
    const msg = `Indizio Squadra ${activeTeam === 'RED' ? 'Rossa' : 'Blu'}: "${cleaned}" (${clueNumber} ${
      clueNumber === 1 ? 'parola' : 'parole'
    }). Toccate i fascicoli sospetti!`;

    setClues(nextClues);
    setClueWord('');
    setStatusMessage(msg);
    if (isOnline) {
      void pushState(board, activeTeam, nextClues, winnerTeam, winReason, msg);
    }
  };

  const handlePassTurn = () => {
    if (winnerTeam) return;
    tabletopSound.playTokenPlace();
    const nextTeam: TeamSide = activeTeam === 'RED' ? 'BLUE' : 'RED';
    const msg = `Turno passato alla Squadra ${nextTeam === 'RED' ? 'Rossa' : 'Blu'}.`;
    setActiveTeam(nextTeam);
    setStatusMessage(msg);
    if (isOnline) {
      void pushState(board, nextTeam, clues, winnerTeam, winReason, msg);
    }
  };

  const handleRevealCard = (index: number) => {
    if (winnerTeam) return;
    const card = board[index];
    if (!card || card.revealed) return;

    tabletopSound.playCardFlip();
    const nextBoard = board.map((c, idx) =>
      idx === index ? { ...c, revealed: true } : c
    );

    let nextTeam: TeamSide = activeTeam;
    let nextWinner: TeamSide | null = null;
    let nextReason = '';
    let nextMsg = '';

    if (card.role === 'ASSASSIN') {
      tabletopSound.playBellChime();
      nextWinner = activeTeam === 'RED' ? 'BLUE' : 'RED';
      nextReason = `La Squadra ${activeTeam === 'RED' ? 'Rossa' : 'Blu'} ha svelato l'Assassino (${card.word})!`;
      nextMsg = nextReason;
    } else {
      const remRed = nextBoard.filter((c) => c.role === 'RED' && !c.revealed).length;
      const remBlue = nextBoard.filter((c) => c.role === 'BLUE' && !c.revealed).length;

      if (remRed === 0) {
        tabletopSound.playPrizeFanfare();
        nextWinner = 'RED';
        nextReason = 'La Squadra Rossa ha contattato tutti i 9 agenti segreti!';
        nextMsg = nextReason;
      } else if (remBlue === 0) {
        tabletopSound.playPrizeFanfare();
        nextWinner = 'BLUE';
        nextReason = 'La Squadra Blu ha contattato tutti gli 8 agenti segreti!';
        nextMsg = nextReason;
      } else if (card.role === activeTeam) {
        nextMsg = `Timbro confermato! "${card.word}" è un agente della Squadra ${
          activeTeam === 'RED' ? 'Rossa' : 'Blu'
        }. Potete continuare o passare.`;
      } else if (card.role === 'NEUTRAL') {
        nextTeam = activeTeam === 'RED' ? 'BLUE' : 'RED';
        nextMsg = `"${card.word}" era un testimone civile neutrale. Turno passa alla Squadra ${
          nextTeam === 'RED' ? 'Rossa' : 'Blu'
        }.`;
      } else {
        tabletopSound.playBellChime();
        nextTeam = activeTeam === 'RED' ? 'BLUE' : 'RED';
        nextMsg = `Ahi! "${card.word}" apparteneva alla squadra avversaria! Tocca alla Squadra ${
          nextTeam === 'RED' ? 'Rossa' : 'Blu'
        }.`;
      }
    }

    setBoard(nextBoard);
    setActiveTeam(nextTeam);
    setWinnerTeam(nextWinner);
    setWinReason(nextReason);
    setStatusMessage(nextMsg);

    if (nextWinner) {
      const winningPlayers = nextWinner === 'RED' ? redTeam : blueTeam;
      if (winningPlayers[0]) onRecordWin(winningPlayers[0].id);
    }

    if (isOnline) {
      void pushState(nextBoard, nextTeam, clues, nextWinner, nextReason, nextMsg);
    }
  };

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
                Dossier 5×5
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-100">
                Codice Segreto · Agenti
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  Live {onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              25 Fascicoli Top-Secret su Cartoncino Avorio · Flip 3D e Timbro in Ceralacca · Attenti all&apos;Assassino
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              if (isSpymasterView) {
                setIsSpymasterView(false);
              } else {
                setConfirmSpymasterModal(true);
              }
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isSpymasterView
                ? 'brass-plaque font-bold'
                : 'bg-stone-900 border-stone-700 text-amber-300 hover:border-amber-500'
            }`}
          >
            {isSpymasterView ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{isSpymasterView ? 'Nascondi Chiave Capospia' : 'Chiave Capospia (Segreta)'}</span>
          </button>

          <button
            onClick={handlePassTurn}
            disabled={Boolean(winnerTeam)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Passa Turno</span>
          </button>

          <button
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni' : 'Disattiva suoni'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            onClick={resetGame}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Nuovi Dossier</span>
          </button>
        </div>
      </div>

      {/* Team Scoreboard & Active Turn Banner */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div
          className={`md:col-span-4 p-4 rounded-xl border transition-all ${
            activeTeam === 'RED' && !winnerTeam
              ? 'bg-red-950/55 border-red-400 shadow-[0_0_20px_rgba(239,68,68,0.2)]'
              : 'wood-walnut-frame'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-bold text-red-300">Agenti Squadra Rossa</span>
            <span className="text-lg font-mono-num font-extrabold text-red-200">
              {redRemaining} da scoprire
            </span>
          </div>
          <div className="text-xs text-stone-300 mt-1 truncate">
            {redTeam.length > 0 ? redTeam.map((p) => p.name).join(', ') : 'Operativi Rossi'}
          </div>
        </div>

        <div className="md:col-span-4 p-4 rounded-xl wood-walnut-frame flex flex-col justify-center text-center">
          <div className="text-xs font-mono-num font-bold text-amber-400">
            TURNO OPERATIVO: {activeTeam === 'RED' ? 'SQUADRA ROSSA' : 'SQUADRA BLU'}
          </div>
          <div className="text-xs text-stone-200 mt-1 leading-relaxed">{statusMessage}</div>
        </div>

        <div
          className={`md:col-span-4 p-4 rounded-xl border transition-all ${
            activeTeam === 'BLUE' && !winnerTeam
              ? 'bg-blue-950/55 border-blue-400 shadow-[0_0_20px_rgba(59,130,246,0.2)]'
              : 'wood-walnut-frame'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-bold text-blue-300">Agenti Squadra Blu</span>
            <span className="text-lg font-mono-num font-extrabold text-blue-200">
              {blueRemaining} da scoprire
            </span>
          </div>
          <div className="text-xs text-stone-300 mt-1 truncate">
            {blueTeam.length > 0 ? blueTeam.map((p) => p.name).join(', ') : 'Operativi Blu'}
          </div>
        </div>
      </div>

      {/* Main Split: 5x5 Dossier Grid on Baize Felt (8 cols) + Spymaster Clue Panel (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* 5x5 Tactile Dossier Grid */}
        <div className="xl:col-span-8 rounded-xl wood-walnut-frame p-3 sm:p-4">
          <div className="rounded-lg bg-baize-felt baize-stitched p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
            {board.map((card, idx) => {
              const showColor = card.revealed || isSpymasterView || Boolean(winnerTeam);
              const serialNum = String(idx + 1).padStart(2, '0');
              const stampAngle = ((idx * 13) % 14) - 7;

              // Default unrevealed Ivory Dossier Card
              let cardClass =
                'bg-gradient-to-b from-[#faf3e3] to-[#eadbc0] text-stone-900 border-[#a38052] shadow-[0_6px_14px_rgba(0,0,0,0.45)] hover:border-amber-500 hover:-translate-y-0.5';
              let stampBadgeClass = '';
              let stampText = '';

              if (showColor) {
                if (card.role === 'RED') {
                  cardClass = card.revealed
                    ? 'bg-gradient-to-br from-red-700 to-red-900 text-white border-red-300 animate-card-reveal shadow-lg'
                    : 'bg-red-950/85 text-red-100 border-red-400/80';
                  stampBadgeClass = 'border-red-200/80 bg-red-950/70 text-red-100';
                  stampText = 'AGENTE ROSSO';
                } else if (card.role === 'BLUE') {
                  cardClass = card.revealed
                    ? 'bg-gradient-to-br from-blue-700 to-blue-900 text-white border-blue-300 animate-card-reveal shadow-lg'
                    : 'bg-blue-950/85 text-blue-100 border-blue-400/80';
                  stampBadgeClass = 'border-blue-200/80 bg-blue-950/70 text-blue-100';
                  stampText = 'AGENTE BLU';
                } else if (card.role === 'ASSASSIN') {
                  cardClass = card.revealed
                    ? 'bg-stone-950 text-amber-300 border-red-500 ring-2 ring-red-500 animate-card-reveal shadow-xl'
                    : 'bg-stone-950 text-amber-300 border-amber-500/80';
                  stampBadgeClass = 'border-red-500 bg-red-950 text-amber-300';
                  stampText = 'ASSASSINO';
                } else {
                  cardClass = card.revealed
                    ? 'bg-gradient-to-b from-[#d6cbb9] to-[#b5a68e] text-stone-900 border-stone-500 animate-card-reveal opacity-90'
                    : 'bg-stone-800/85 text-stone-300 border-stone-600';
                  stampBadgeClass = 'border-stone-700 bg-stone-900/75 text-stone-200';
                  stampText = 'CIVILE';
                }
              }

              return (
                <button
                  key={`${card.word}-${idx}`}
                  type="button"
                  disabled={card.revealed || Boolean(winnerTeam)}
                  onClick={() => handleRevealCard(idx)}
                  className={`relative min-h-[88px] sm:min-h-[102px] p-2.5 rounded-xl border-2 flex flex-col justify-between text-center transition-all cursor-pointer disabled:cursor-default overflow-hidden ${cardClass}`}
                >
                  {/* Top Dossier Header with Serial & Binder Hole */}
                  <div className="w-full flex items-center justify-between text-[9px] font-mono-num opacity-70 px-0.5">
                    <span>DOSSIER #{serialNum}</span>
                    <span className="w-2 h-2 rounded-full bg-black/25 border border-black/20" />
                  </div>

                  {/* Center Secret Code Word */}
                  <div className="my-auto py-1">
                    <span className="text-xs sm:text-sm font-extrabold tracking-wider block">
                      {card.word}
                    </span>
                  </div>

                  {/* Bottom Stamp / Confidentiality Bar */}
                  {showColor ? (
                    <div
                      style={{ transform: `rotate(${stampAngle}deg)` }}
                      className={`mx-auto px-2 py-0.5 rounded border text-[9px] font-mono-num font-bold tracking-widest uppercase flex items-center gap-1 ${stampBadgeClass}`}
                    >
                      {card.role === 'ASSASSIN' && <Skull className="w-2.5 h-2.5" />}
                      <span>{stampText}</span>
                    </div>
                  ) : (
                    <div className="w-full border-t border-amber-900/25 pt-0.5 text-[8px] font-mono-num tracking-widest uppercase text-amber-950/60">
                      RISERVATO
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Sidebar: Spymaster Clue Console & Clue History */}
        <div className="xl:col-span-4 space-y-4">
          <form
            onSubmit={handleSubmitClue}
            className="rounded-xl wood-walnut-frame p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-display font-semibold text-stone-100">
                Trasmetti Indizio del Capospia
              </h2>
              <p className="text-xs text-stone-400 mt-0.5">
                Una sola parola + il numero di fascicoli collegati sul tavolo.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                value={clueWord}
                onChange={(e) => setClueWord(e.target.value)}
                placeholder="Parola..."
                maxLength={22}
                className="col-span-2 px-3.5 py-2.5 rounded-lg bg-[#14100d] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
              />
              <select
                value={clueNumber}
                onChange={(e) => setClueNumber(Number(e.target.value))}
                className="px-3 py-2.5 rounded-lg bg-[#14100d] border border-stone-700 text-sm font-mono-num text-amber-300 focus:outline-none focus:border-amber-500"
                aria-label="Numero di parole collegate"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!clueWord.trim() || Boolean(winnerTeam)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg brass-plaque disabled:opacity-40 font-bold text-xs transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Trasmetti Indizio alla Squadra</span>
            </button>

            <button
              type="button"
              disabled={Boolean(winnerTeam)}
              onClick={() => {
                const auto = computeDeterministicSpymasterClue(board, activeTeam);
                tabletopSound.playTokenPlace();
                const entry: ClueEntry = {
                  team: activeTeam,
                  word: auto.clueWord,
                  count: auto.count,
                  by: 'Algoritmo Deterministico',
                };
                const nextClues = [entry, ...clues].slice(0, 12);
                const msg = `Indizio Algoritmo Deterministico (${
                  activeTeam === 'RED' ? 'Rossa' : 'Blu'
                }): "${auto.clueWord}" (${auto.count} ${
                  auto.count === 1 ? 'parola' : 'parole'
                }).`;
                setClues(nextClues);
                setStatusMessage(msg);
                if (isOnline) {
                  void pushState(board, activeTeam, nextClues, winnerTeam, winReason, msg);
                }
              }}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-medium text-xs transition-colors cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5 text-amber-400" />
              <span>Calcola Indizio (Motore Deterministico · 0 AI)</span>
            </button>
          </form>

          <div className="rounded-xl wood-walnut-frame p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-stone-100">
              Registro Indizi Cifrati
            </h3>
            {clues.length === 0 ? (
              <p className="text-xs text-stone-400">
                Nessun indizio trasmesso. Il Capospia Rosso può sbloccare la Chiave Capospia sul proprio telefono e inviare il primo codice.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {clues.map((c, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                      c.team === 'RED'
                        ? 'bg-red-950/40 border-red-800/60 text-red-100'
                        : 'bg-blue-950/40 border-blue-800/60 text-blue-100'
                    }`}
                  >
                    <div>
                      <span className="font-bold tracking-wide">{c.word}</span>
                      <span className="text-stone-400 ml-2">({c.by})</span>
                    </div>
                    <span className="font-mono-num font-bold text-amber-300">×{c.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Privacy Confirmation Modal for Spymaster Key */}
      {confirmSpymasterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-xl wood-walnut-frame p-6 space-y-4 text-center">
            <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
            <h3 className="text-lg font-display font-bold text-stone-100">
              Conferma Ruolo Capospia
            </h3>
            <p className="text-xs text-stone-300 leading-relaxed">
              Questa vista svela i timbri segreti di tutti i 25 fascicoli, inclusa la posizione dell&apos;Assassino. Assicurati che gli altri giocatori non guardino il tuo schermo!
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={() => setConfirmSpymasterModal(false)}
                className="flex-1 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 cursor-pointer"
              >
                Annulla
              </button>
              <button
                onClick={() => {
                  tabletopSound.playCardFlip();
                  setIsSpymasterView(true);
                  setConfirmSpymasterModal(false);
                }}
                className="flex-1 py-2.5 rounded-lg brass-plaque text-xs font-bold cursor-pointer"
              >
                Sono Capospia
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal */}
      {winnerTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl wood-walnut-frame p-6 text-center space-y-4 shadow-2xl">
            <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-2xl font-display font-bold text-amber-300">
              Vince la Squadra {winnerTeam === 'RED' ? 'Rossa' : 'Blu'}!
            </h2>
            <p className="text-sm text-stone-300">{winReason}</p>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={resetGame}
                className="flex-1 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
              >
                Nuova Missione
              </button>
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
