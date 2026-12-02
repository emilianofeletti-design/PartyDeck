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
  KeyRound,
  LayoutGrid,
  History,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc } from '../services/roomService';
import { computeDeterministicSpymasterClue } from '../utils/deterministicEngine';
import { MobileCollapsible } from './MobileCollapsible';

interface CodiceSegretoGameProps {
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

// Strictly 9 top-level keys (well below Firestore 30-key limit)
interface CodiceSegretoState {
  kind: 'CODICE_SEGRETO';
  board: WordCard[];
  activeTeam: TeamSide;
  clues: ClueEntry[];
  winnerTeam: TeamSide | null;
  winReason: string;
  statusMessage: string;
  redSpymasterUid: string | null;
  blueSpymasterUid: string | null;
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

function fisherYatesShuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createFreshBoard(): WordCard[] {
  const shuffledWords = fisherYatesShuffle(ITALIAN_WORD_BANK).slice(0, 25);

  const roles = fisherYatesShuffle<CardRole>([
    ...Array<CardRole>(9).fill('RED'),
    ...Array<CardRole>(8).fill('BLUE'),
    ...Array<CardRole>(7).fill('NEUTRAL'),
    'ASSASSIN',
  ]);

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
  onMutateGameState,
}) => {
  const isOnline = Boolean(onlineRoom && (onPushGameState || onMutateGameState));
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  const [board, setBoard] = useState<WordCard[]>(() => createFreshBoard());
  const [activeTeam, setActiveTeam] = useState<TeamSide>('RED');
  const [redSpymasterUid, setRedSpymasterUid] = useState<string | null>(null);
  const [blueSpymasterUid, setBlueSpymasterUid] = useState<string | null>(null);
  const [localSpymasterView, setLocalSpymasterView] = useState<boolean>(false);
  const [confirmSpymasterModal, setConfirmSpymasterModal] = useState<boolean>(false);
  const [clueWord, setClueWord] = useState<string>('');
  const [clueNumber, setClueNumber] = useState<number>(2);
  const [clues, setClues] = useState<ClueEntry[]>([]);
  const [winnerTeam, setWinnerTeam] = useState<TeamSide | null>(null);
  const [winReason, setWinReason] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());
  const [compactMobileGrid, setCompactMobileGrid] = useState<boolean>(false);
  const [cluePopupOpen, setCluePopupOpen] = useState<boolean>(false);
  const [clueError, setClueError] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Turno Squadra Rossa: il Capospia fornisce un indizio di una parola + numero.'
  );

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  // Regola 1 Telefono = 1 Singolo Giocatore Umano
  const myPhonePlayerId = useMemo(() => {
    if (isOnline && currentUid) return currentUid;
    const firstHuman = players.find((p) => !p.isBot);
    return firstHuman?.id ?? players[0]?.id ?? null;
  }, [isOnline, currentUid, players]);

  const { redTeam, blueTeam } = useMemo(() => {
    const red: TablePlayer[] = [];
    const blue: TablePlayer[] = [];
    players.forEach((p, idx) => {
      const normalized = isOnline ? p : { ...p, isBot: p.id !== myPhonePlayerId };
      if (!isOnline && normalized.id === myPhonePlayerId) {
        red.push(normalized);
      } else if (idx % 2 === 0) {
        red.push(normalized);
      } else {
        blue.push(normalized);
      }
    });
    return { redTeam: red, blueTeam: blue };
  }, [players, isOnline, myPhonePlayerId]);

  const myPlayer = useMemo(
    () => (myPhonePlayerId ? players.find((p) => p.id === myPhonePlayerId) || null : null),
    [players, myPhonePlayerId]
  );

  const myTeam: TeamSide | null = useMemo(() => {
    if (!myPhonePlayerId) return null;
    if (redTeam.some((p) => p.id === myPhonePlayerId)) return 'RED';
    if (blueTeam.some((p) => p.id === myPhonePlayerId)) return 'BLUE';
    return 'RED';
  }, [myPhonePlayerId, redTeam, blueTeam]);

  const myTeamSpymasterUid = myTeam === 'RED' ? redSpymasterUid : myTeam === 'BLUE' ? blueSpymasterUid : null;
  const amIOnlineSpymaster = Boolean(
    isOnline && currentUid && (redSpymasterUid === currentUid || blueSpymasterUid === currentUid)
  );
  const canClaimSpymasterOnline = Boolean(
    isOnline && currentUid && myTeam && !myTeamSpymasterUid && !winnerTeam
  );

  // Online: ONLY the claimed Capospia sees the secret color key on their phone!
  const isSpymasterView = isOnline ? amIOnlineSpymaster : localSpymasterView;

  const isMyTeamsTurn = myTeam === activeTeam;
  const myTeamSize = myTeam === 'RED' ? redTeam.length : myTeam === 'BLUE' ? blueTeam.length : 0;

  // Operatives tap cards on their own team's turn ONLY (in local mode, Blue team is played by CPU!)
  const canTapCardsNow = Boolean(
    !winnerTeam &&
      isMyTeamsTurn &&
      (!isOnline || !amIOnlineSpymaster || myTeamSize <= 1) &&
      (isOnline || !localSpymasterView)
  );

  // Only the active team's Capospia (or local player on Red turn) can send clues
  const canSendClueNow = Boolean(
    !winnerTeam &&
      isMyTeamsTurn &&
      (!isOnline ||
        amIOnlineSpymaster ||
        (myTeam === 'RED' && !redSpymasterUid) ||
        (myTeam === 'BLUE' && !blueSpymasterUid))
  );

  const commitState = useCallback(
    async (nextState: CodiceSegretoState) => {
      if (!isOnline) return;
      if (onMutateGameState) {
        await onMutateGameState(() => nextState as unknown as Record<string, unknown>);
      } else if (onPushGameState) {
        await onPushGameState(nextState as unknown as Record<string, unknown>);
      }
    },
    [isOnline, onMutateGameState, onPushGameState]
  );

  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as Partial<CodiceSegretoState>;
    if (gs.kind !== 'CODICE_SEGRETO') return;
    if (Array.isArray(gs.board)) setBoard(gs.board);
    if (gs.activeTeam) setActiveTeam(gs.activeTeam);
    if (Array.isArray(gs.clues)) setClues(gs.clues);
    if (gs.winnerTeam !== undefined) setWinnerTeam(gs.winnerTeam);
    if (typeof gs.winReason === 'string') setWinReason(gs.winReason);
    if (typeof gs.statusMessage === 'string') setStatusMessage(gs.statusMessage);
    if (gs.redSpymasterUid !== undefined) setRedSpymasterUid(gs.redSpymasterUid);
    if (gs.blueSpymasterUid !== undefined) setBlueSpymasterUid(gs.blueSpymasterUid);
  }, [isOnline, onlineRoom?.gameState]);

  const resetGame = useCallback(() => {
    if (isOnline && !isHost) return;
    const fresh = createFreshBoard();
    const msg =
      'Nuovi 25 fascicoli top-secret disposti sul tavolo. Ogni squadra elegge il proprio Capospia dal telefono!';
    tabletopSound.playCardFlip();
    setBoard(fresh);
    setActiveTeam('RED');
    setClues([]);
    setWinnerTeam(null);
    setWinReason('');
    setStatusMessage(msg);
    setRedSpymasterUid(null);
    setBlueSpymasterUid(null);
    setLocalSpymasterView(false);
    if (isOnline) {
      void commitState({
        kind: 'CODICE_SEGRETO',
        board: fresh,
        activeTeam: 'RED',
        clues: [],
        winnerTeam: null,
        winReason: '',
        statusMessage: msg,
        redSpymasterUid: null,
        blueSpymasterUid: null,
      });
    }
  }, [isOnline, isHost, commitState]);

  useEffect(() => {
    if (isOnline && isHost) {
      const gs = onlineRoom?.gameState as { kind?: string } | undefined;
      if (gs?.kind !== 'CODICE_SEGRETO') {
        resetGame();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, isHost]);

  const handleClaimOnlineSpymaster = async () => {
    if (!isOnline || !currentUid || !myTeam || myTeamSpymasterUid) return;
    tabletopSound.playCardFlip();
    setConfirmSpymasterModal(false);

    if (onMutateGameState) {
      await onMutateGameState((cur) => {
        const gs = cur as Partial<CodiceSegretoState>;
        if (gs.kind !== 'CODICE_SEGRETO') return null;
        if (myTeam === 'RED' && gs.redSpymasterUid) return null;
        if (myTeam === 'BLUE' && gs.blueSpymasterUid) return null;
        return {
          ...gs,
          redSpymasterUid: myTeam === 'RED' ? currentUid : gs.redSpymasterUid ?? null,
          blueSpymasterUid: myTeam === 'BLUE' ? currentUid : gs.blueSpymasterUid ?? null,
          statusMessage: `${myPlayer?.name || 'Un giocatore'} ha assunto il ruolo di Capospia per la Squadra ${
            myTeam === 'RED' ? 'Rossa' : 'Blu'
          }.`,
        };
      });
    }
  };

  const redRemaining = useMemo(
    () => board.filter((c) => c.role === 'RED' && !c.revealed).length,
    [board]
  );
  const blueRemaining = useMemo(
    () => board.filter((c) => c.role === 'BLUE' && !c.revealed).length,
    [board]
  );

  const redSpyName = useMemo(
    () => players.find((p) => p.id === redSpymasterUid)?.name || null,
    [players, redSpymasterUid]
  );
  const blueSpyName = useMemo(
    () => players.find((p) => p.id === blueSpymasterUid)?.name || null,
    [players, blueSpymasterUid]
  );

  const handleSubmitClue = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = clueWord.trim().toUpperCase().split(/\s+/)[0];
    if (!cleaned || winnerTeam || !canSendClueNow) return;

    // Regola ufficiale: l'indizio non può coincidere con nessun fascicolo coperto sul tavolo
    const collidesWithBoard = board.some(
      (c) => !c.revealed && (c.word === cleaned || c.word.includes(cleaned) || cleaned.includes(c.word))
    );
    if (collidesWithBoard) {
      setClueError('Parola non ammessa: è già presente nei fascicoli coperti sul tavolo!');
      return;
    }

    setClueError('');
    tabletopSound.playTokenPlace();
    const entry: ClueEntry = {
      team: activeTeam,
      word: cleaned,
      count: clueNumber,
      by: myPlayer?.name || (activeTeam === 'RED' ? 'Capospia Rosso' : 'Capospia Blu'),
    };
    const nextClues = [entry, ...clues].slice(0, 12);
    const msg = `Indizio Squadra ${activeTeam === 'RED' ? 'Rossa' : 'Blu'}: "${cleaned}" (${clueNumber} ${
      clueNumber === 1 ? 'parola' : 'parole'
    }). Gli operativi possono toccare i fascicoli!`;

    setClues(nextClues);
    setClueWord('');
    setStatusMessage(msg);
    setCluePopupOpen(false);
    if (isOnline) {
      void commitState({
        kind: 'CODICE_SEGRETO',
        board,
        activeTeam,
        clues: nextClues,
        winnerTeam,
        winReason,
        statusMessage: msg,
        redSpymasterUid,
        blueSpymasterUid,
      });
    }
  };

  const handlePassTurn = () => {
    if (winnerTeam || !isMyTeamsTurn) return;
    tabletopSound.playTokenPlace();
    const nextTeam: TeamSide = activeTeam === 'RED' ? 'BLUE' : 'RED';
    const msg = `Turno passato alla Squadra ${nextTeam === 'RED' ? 'Rossa' : 'Blu'}.`;
    setActiveTeam(nextTeam);
    setStatusMessage(msg);
    if (isOnline) {
      void commitState({
        kind: 'CODICE_SEGRETO',
        board,
        activeTeam: nextTeam,
        clues,
        winnerTeam,
        winReason,
        statusMessage: msg,
        redSpymasterUid,
        blueSpymasterUid,
      });
    }
  };

  const handleRevealCard = (index: number) => {
    if (!canTapCardsNow) return;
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
      void commitState({
        kind: 'CODICE_SEGRETO',
        board: nextBoard,
        activeTeam: nextTeam,
        clues,
        winnerTeam: nextWinner,
        winReason: nextReason,
        statusMessage: nextMsg,
        redSpymasterUid,
        blueSpymasterUid,
      });
    }
  };

  // --- MOTORE LOCALE 1 TELEFONO = 1 GIOCATORE: Capospia CPU Rosso + Squadra Avversaria Blu CPU ---
  useEffect(() => {
    if (isOnline || winnerTeam) return;

    // 1. All'inizio del turno Rosso (quando il giocatore è Agente Operativo), il Capospia CPU Rosso invia automaticamente un indizio se manca
    if (activeTeam === 'RED' && !localSpymasterView) {
      const latestIsRed = clues.length > 0 && clues[0].team === 'RED';
      if (!latestIsRed) {
        const timer = window.setTimeout(() => {
          const auto = computeDeterministicSpymasterClue(board, 'RED');
          tabletopSound.playTokenPlace();
          const entry: ClueEntry = {
            team: 'RED',
            word: auto.clueWord,
            count: auto.count,
            by: 'Capospia CPU Rosso',
          };
          setClues((prev) => [entry, ...prev].slice(0, 12));
          setStatusMessage(
            `Capospia CPU Rosso trasmette "${auto.clueWord}" ×${auto.count}. Tocca i fascicoli della tua squadra!`
          );
        }, 650);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    // 2. Turno della Squadra Blu (CPU): trasmette un indizio deterministico e rivela 1-2 fascicoli con passo realistico
    if (activeTeam === 'BLUE') {
      const timer = window.setTimeout(() => {
        const auto = computeDeterministicSpymasterClue(board, 'BLUE');
        const unrevealedBlue = board
          .map((c, i) => ({ c, i }))
          .filter(({ c }) => !c.revealed && c.role === 'BLUE');
        const unrevealedNeutral = board
          .map((c, i) => ({ c, i }))
          .filter(({ c }) => !c.revealed && c.role === 'NEUTRAL');

        const picks: number[] = [];
        const matchedIdx = auto.matchedWords
          .map((w) => board.findIndex((c) => c.word === w && !c.revealed))
          .filter((idx) => idx >= 0);

        // Il team Blu CPU indovina 1-2 carte collegate (con una piccola probabilità di toccare un civile neutrale)
        if (matchedIdx.length > 0) {
          picks.push(matchedIdx[0]);
          if (matchedIdx.length >= 2 && Math.random() < 0.55) {
            picks.push(matchedIdx[1]);
          } else if (unrevealedNeutral.length > 0 && Math.random() < 0.28) {
            picks.push(unrevealedNeutral[Math.floor(Math.random() * unrevealedNeutral.length)].i);
          }
        } else if (unrevealedBlue.length > 0) {
          picks.push(unrevealedBlue[0].i);
        }

        const nextBoard = board.map((c, i) => (picks.includes(i) ? { ...c, revealed: true } : c));
        const pickedWords = picks.map((i) => board[i].word).join(', ');
        const remBlueAfter = nextBoard.filter((c) => c.role === 'BLUE' && !c.revealed).length;

        const entry: ClueEntry = {
          team: 'BLUE',
          word: auto.clueWord,
          count: auto.count,
          by: 'Capospia CPU Blu',
        };
        setClues((prev) => [entry, ...prev].slice(0, 12));
        setBoard(nextBoard);
        tabletopSound.playCardFlip();

        if (remBlueAfter === 0) {
          tabletopSound.playPrizeFanfare();
          setWinnerTeam('BLUE');
          const reason = 'La Squadra Blu (CPU) ha contattato tutti gli 8 agenti segreti!';
          setWinReason(reason);
          setStatusMessage(reason);
          if (blueTeam[0]) onRecordWin(blueTeam[0].id);
        } else {
          setActiveTeam('RED');
          setStatusMessage(
            `Squadra Blu (CPU) su "${auto.clueWord}" ×${auto.count} rivela: ${pickedWords || 'nessuna carta'}. Tocca di nuovo alla Squadra Rossa!`
          );
        }
      }, 1150);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline, winnerTeam, activeTeam, localSpymasterView, clues, board, blueTeam, onRecordWin]);

  return (
    <div className="max-w-[1360px] mx-auto px-2 sm:px-6 py-2 sm:py-6 space-y-2.5 sm:space-y-5">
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
                  Codice Segreto
                </h1>
                {isOnline && (
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono-num text-emerald-400 shrink-0">
                    <Wifi className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Live </span>{onlineRoom?.roomId}
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-xs text-stone-400 mt-0.5">
                25 Fascicoli Top-Secret · 1 Capospia per squadra dal proprio telefono · Attenti all&apos;Assassino
              </p>
            </div>
          </div>

          <button
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="sm:hidden w-9 h-9 flex items-center justify-center rounded-lg bg-stone-900 border border-stone-800 text-stone-300 shrink-0 cursor-pointer"
            aria-label={muted ? 'Attiva suoni' : 'Disattiva suoni'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap">
          {/* Online: Claim Spymaster for own team (1 per team); Local: Toggle Spymaster view */}
          {isOnline ? (
            canClaimSpymasterOnline ? (
              <button
                onClick={() => setConfirmSpymasterModal(true)}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-amber-500/70 text-amber-300 hover:bg-amber-500/15 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Capospia {myTeam === 'RED' ? 'Rosso' : 'Blu'}</span>
              </button>
            ) : amIOnlineSpymaster ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg brass-plaque text-xs font-bold whitespace-nowrap shrink-0">
                <Eye className="w-3.5 h-3.5" />
                <span>Chiave Attiva</span>
              </span>
            ) : null
          ) : (
            <button
              onClick={() => {
                if (localSpymasterView) {
                  setLocalSpymasterView(false);
                } else {
                  setConfirmSpymasterModal(true);
                }
              }}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                localSpymasterView
                  ? 'brass-plaque font-bold'
                  : 'bg-stone-900 border-stone-700 text-amber-300 hover:border-amber-500'
              }`}
            >
              {localSpymasterView ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{localSpymasterView ? 'Nascondi Chiave' : 'Chiave Capospia'}</span>
            </button>
          )}

          <button
            onClick={handlePassTurn}
            disabled={Boolean(winnerTeam) || !isMyTeamsTurn}
            className="flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Passa</span>
          </button>

          <button
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="hidden sm:flex p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni' : 'Disattiva suoni'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && (
            <button
              onClick={resetGame}
              className="flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuovi Dossier</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Phone Identity & Turn Status Bar (1 Telefono = 1 Giocatore — Online e Locale) */}
      {myPlayer && myTeam && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs ${
            isMyTeamsTurn && !winnerTeam
              ? myTeam === 'RED'
                ? 'bg-red-950/45 border-red-500/70 text-red-100'
                : 'bg-blue-950/45 border-blue-500/70 text-blue-100'
              : 'bg-[#161c18] border-stone-800 text-stone-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                myTeam === 'RED' ? 'bg-red-500' : 'bg-blue-500'
              }`}
            />
            <span className="font-semibold text-stone-100">
              {myPlayer.name} <span className="hidden sm:inline">(Questo Telefono)</span>
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className={myTeam === 'RED' ? 'text-red-300 font-semibold' : 'text-blue-300 font-semibold'}>
              Sq. {myTeam === 'RED' ? 'Rossa' : 'Blu'}
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="text-amber-300 font-medium">
              {isSpymasterView ? 'Capospia' : 'Operativo'}
            </span>
          </div>
          <div className="font-mono-num font-bold text-[11px] sm:text-xs">
            {winnerTeam
              ? `Vince Sq. ${winnerTeam === 'RED' ? 'Rossa' : 'Blu'}`
              : isMyTeamsTurn
              ? isSpymasterView
                ? 'INVIA L’INDIZIO'
                : 'TOCCA I FASCICOLI'
              : `Turno Sq. ${activeTeam === 'RED' ? 'Rossa' : 'Blu'}${!isOnline ? ' (CPU)' : ''}`}
          </div>
        </div>
      )}

      {/* Team Scoreboard & Active Turn Banner: ultra-compact on mobile, 12-col on desktop */}
      <div className="grid grid-cols-2 md:grid-cols-12 gap-1.5 sm:gap-4">
        <div
          className={`md:col-span-4 px-2.5 py-1.5 sm:p-4 rounded-xl border transition-all ${
            activeTeam === 'RED' && !winnerTeam
              ? 'bg-red-950/55 border-red-400 shadow-[0_0_20px_rgba(239,68,68,0.2)]'
              : 'wood-walnut-frame'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs sm:text-sm font-display font-bold text-red-300 truncate">
              <span className="hidden sm:inline">Agenti </span>Rossa
            </span>
            <span className="text-sm sm:text-lg font-mono-num font-extrabold text-red-200 shrink-0">
              {redRemaining}
              <span className="hidden sm:inline text-xs font-normal"> rim.</span>
            </span>
          </div>
          <div className="hidden sm:block text-xs text-stone-300 mt-0.5 truncate">
            {redTeam.length > 0 ? redTeam.map((p) => p.name).join(', ') : 'Operativi Rossi'}
          </div>
          {isOnline && (
            <div className="text-[10px] sm:text-[11px] text-amber-300/90 mt-0.5 truncate">
              Capo: {redSpyName || '—'}
            </div>
          )}
        </div>

        <div
          className={`md:col-span-4 md:order-3 px-2.5 py-1.5 sm:p-4 rounded-xl border transition-all ${
            activeTeam === 'BLUE' && !winnerTeam
              ? 'bg-blue-950/55 border-blue-400 shadow-[0_0_20px_rgba(59,130,246,0.2)]'
              : 'wood-walnut-frame'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs sm:text-sm font-display font-bold text-blue-300 truncate">
              <span className="hidden sm:inline">Agenti </span>Blu
            </span>
            <span className="text-sm sm:text-lg font-mono-num font-extrabold text-blue-200 shrink-0">
              {blueRemaining}
              <span className="hidden sm:inline text-xs font-normal"> rim.</span>
            </span>
          </div>
          <div className="hidden sm:block text-xs text-stone-300 mt-0.5 truncate">
            {blueTeam.length > 0 ? blueTeam.map((p) => p.name).join(', ') : 'Operativi Blu'}
          </div>
          {isOnline && (
            <div className="text-[10px] sm:text-[11px] text-amber-300/90 mt-0.5 truncate">
              Capo: {blueSpyName || '—'}
            </div>
          )}
        </div>

        <div className="col-span-2 md:col-span-4 md:order-2 px-2.5 py-1.5 sm:p-4 rounded-xl wood-walnut-frame flex flex-col justify-center text-center">
          <div className="hidden sm:block text-xs font-mono-num font-bold text-amber-400">
            TURNO: {activeTeam === 'RED' ? 'SQUADRA ROSSA' : 'SQUADRA BLU'}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-200 sm:mt-0.5 leading-snug truncate sm:whitespace-normal">
            {statusMessage}
          </div>
        </div>
      </div>

      {/* Main Split: 5x5 Dossier Grid on Baize Felt (8 cols) + Spymaster Clue Panel (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-6 items-start">
        {/* 5x5 Tactile Dossier Grid with Active Clue Strip & Mobile 3-col / 5x5 Toggle */}
        <div className="xl:col-span-8 rounded-xl wood-walnut-frame p-1.5 sm:p-4 space-y-1.5 sm:space-y-3">
          {/* Compact Top Strip inside Board Frame: Latest Clue + Mobile Grid Density Toggle */}
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#121915]/90 border border-stone-800/80 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              {clues.length > 0 ? (
                <>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      clues[0].team === 'RED' ? 'bg-red-500' : 'bg-blue-500'
                    }`}
                  />
                  <span className="text-stone-400 shrink-0">Indizio:</span>
                  <span className="font-bold text-stone-100 truncate">{clues[0].word}</span>
                  <span className="font-mono-num font-bold text-amber-300 shrink-0">
                    ×{clues[0].count}
                  </span>
                </>
              ) : (
                <span className="text-stone-400 truncate">
                  In attesa del primo indizio del Capospia...
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCompactMobileGrid((v) => !v)}
              className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-900 border border-stone-700 text-[11px] font-mono-num font-semibold text-amber-300 shrink-0 cursor-pointer"
              aria-label={compactMobileGrid ? 'Passa a griglia 3 colonne' : 'Passa a griglia 5x5'}
            >
              <LayoutGrid className="w-3 h-3" />
              <span>{compactMobileGrid ? '3 col' : '5×5'}</span>
            </button>
          </div>

          <div
            className={`rounded-lg bg-baize-felt baize-stitched p-1.5 sm:p-4 grid ${
              compactMobileGrid ? 'grid-cols-5 gap-1' : 'grid-cols-3 gap-1.5'
            } sm:grid-cols-5 sm:gap-3`}
          >
            {board.map((card, idx) => {
              const showColor = card.revealed || isSpymasterView || Boolean(winnerTeam);
              const serialNum = String(idx + 1).padStart(2, '0');
              const stampAngle = ((idx * 13) % 14) - 7;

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
                  stampText = 'ROSSO';
                } else if (card.role === 'BLUE') {
                  cardClass = card.revealed
                    ? 'bg-gradient-to-br from-blue-700 to-blue-900 text-white border-blue-300 animate-card-reveal shadow-lg'
                    : 'bg-blue-950/85 text-blue-100 border-blue-400/80';
                  stampBadgeClass = 'border-blue-200/80 bg-blue-950/70 text-blue-100';
                  stampText = 'BLU';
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
                  disabled={card.revealed || !canTapCardsNow}
                  onClick={() => handleRevealCard(idx)}
                  className={`relative ${
                    compactMobileGrid ? 'min-h-[56px] p-1' : 'min-h-[66px] p-1.5'
                  } sm:min-h-[102px] sm:p-2.5 rounded-lg sm:rounded-xl border-2 flex flex-col justify-between text-center transition-all active:scale-95 cursor-pointer disabled:cursor-default overflow-hidden ${cardClass}`}
                >
                  <div
                    className={`w-full items-center justify-between text-[8px] sm:text-[9px] font-mono-num opacity-70 px-0.5 ${
                      compactMobileGrid ? 'hidden sm:flex' : 'flex'
                    }`}
                  >
                    <span>
                      <span className="hidden sm:inline">DOSSIER </span>#{serialNum}
                    </span>
                    <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-black/25 border border-black/20" />
                  </div>

                  <div className="my-auto py-0.5 sm:py-1 w-full">
                    <span
                      className={`${
                        compactMobileGrid ? 'text-[9px] tracking-tight' : 'text-[11px] tracking-wide'
                      } sm:text-sm font-extrabold sm:tracking-wider block leading-tight break-words`}
                    >
                      {card.word}
                    </span>
                  </div>

                  {showColor ? (
                    <div
                      style={{ transform: `rotate(${stampAngle}deg)` }}
                      className={`mx-auto px-1 sm:px-2 py-0.5 rounded border ${
                        compactMobileGrid ? 'text-[7px]' : 'text-[8px]'
                      } sm:text-[9px] font-mono-num font-bold tracking-wider sm:tracking-widest uppercase flex items-center gap-0.5 sm:gap-1 ${stampBadgeClass}`}
                    >
                      {card.role === 'ASSASSIN' && <Skull className="w-2.5 h-2.5 shrink-0" />}
                      <span className="truncate">{compactMobileGrid && card.role === 'ASSASSIN' ? 'KILL' : stampText}</span>
                    </div>
                  ) : (
                    <div
                      className={`w-full border-t border-amber-900/25 pt-0.5 text-[7px] sm:text-[8px] font-mono-num tracking-widest uppercase text-amber-950/60 ${
                        compactMobileGrid ? 'hidden sm:block' : 'block'
                      }`}
                    >
                      RISERVATO
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Sidebar: Spymaster Clue Console & Clue History (2-col Thumb-Zone Dock on mobile, inline on xl) */}
        <div className="xl:col-span-4 grid grid-cols-2 xl:grid-cols-1 gap-2 sm:gap-3.5 xl:space-y-4">
          <MobileCollapsible
            title="Trasmetti Indizio"
            summary={
              canSendClueNow
                ? 'Scrivi parola + numero'
                : `Capospia ${activeTeam === 'RED' ? 'Rosso' : 'Blu'}`
            }
            icon={<Send className="w-4 h-4 text-amber-400" />}
            triggerLabel="Indizio"
            compactMobileTrigger
            open={cluePopupOpen}
            onOpenChange={setCluePopupOpen}
            alwaysOpenOn="xl"
            className="rounded-xl wood-walnut-frame"
            bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5"
          >
            <form onSubmit={handleSubmitClue} className="space-y-3 sm:space-y-4 pt-1">
              <p className="text-xs text-stone-400">
                {isOnline && !canSendClueNow
                  ? `Solo il Capospia della Squadra ${activeTeam === 'RED' ? 'Rossa' : 'Blu'} può inviare l'indizio in questo turno.`
                  : 'Una sola parola + il numero di fascicoli collegati sul tavolo.'}
              </p>

              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={clueWord}
                  disabled={!canSendClueNow}
                  onChange={(e) => {
                    setClueWord(e.target.value);
                    if (clueError) setClueError('');
                  }}
                  placeholder="Parola..."
                  maxLength={22}
                  className="col-span-2 px-3.5 py-2.5 rounded-lg bg-[#14100d] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                />
                <select
                  value={clueNumber}
                  disabled={!canSendClueNow}
                  onChange={(e) => setClueNumber(Number(e.target.value))}
                  className="px-3 py-2.5 rounded-lg bg-[#14100d] border border-stone-700 text-sm font-mono-num text-amber-300 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                  aria-label="Numero di parole collegate"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              {clueError && (
                <div className="px-3 py-2 rounded-lg bg-red-950/60 border border-red-700/70 text-[11px] font-medium text-red-200">
                  {clueError}
                </div>
              )}

              <button
                type="submit"
                disabled={!clueWord.trim() || !canSendClueNow}
                className="w-full flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-lg brass-plaque disabled:opacity-40 font-bold text-xs transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Trasmetti Indizio alla Squadra</span>
              </button>

              <button
                type="button"
                disabled={!canSendClueNow}
                onClick={() => {
                  const auto = computeDeterministicSpymasterClue(board, activeTeam);
                  tabletopSound.playTokenPlace();
                  const entry: ClueEntry = {
                    team: activeTeam,
                    word: auto.clueWord,
                    count: auto.count,
                    by: 'Motore Locale',
                  };
                  const nextClues = [entry, ...clues].slice(0, 12);
                  const msg = `Indizio Suggerito (${
                    activeTeam === 'RED' ? 'Rossa' : 'Blu'
                  }): "${auto.clueWord}" (${auto.count} ${
                    auto.count === 1 ? 'parola' : 'parole'
                  }).`;
                  setClues(nextClues);
                  setStatusMessage(msg);
                  setCluePopupOpen(false);
                  if (isOnline) {
                    void commitState({
                      kind: 'CODICE_SEGRETO',
                      board,
                      activeTeam,
                      clues: nextClues,
                      winnerTeam,
                      winReason,
                      statusMessage: msg,
                      redSpymasterUid,
                      blueSpymasterUid,
                    });
                  }
                }}
                className="w-full flex items-center justify-center gap-2 min-h-[42px] py-2 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 border border-stone-700 text-stone-200 font-medium text-xs transition-colors cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5 text-amber-400" />
                <span>Suggerisci Indizio Automatico</span>
              </button>
            </form>
          </MobileCollapsible>

          <MobileCollapsible
            title={`Registro (${clues.length})`}
            summary={
              clues.length > 0
                ? `"${clues[0].word}" ×${clues[0].count}`
                : 'Nessun indizio'
            }
            icon={<History className="w-4 h-4 text-amber-400" />}
            triggerLabel="Storico"
            compactMobileTrigger
            defaultOpen={false}
            alwaysOpenOn="xl"
            className="rounded-xl wood-walnut-frame"
            bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5"
          >
            {clues.length === 0 ? (
              <p className="text-xs text-stone-400 pt-1">
                Nessun indizio trasmesso. Il Capospia Rosso sblocca la chiave sul proprio telefono e invia il primo codice.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
                {clues.map((c, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 sm:p-3 rounded-lg border text-xs flex items-center justify-between ${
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
          </MobileCollapsible>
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
              {isOnline
                ? `Diventerai l'unico Capospia della Squadra ${
                    myTeam === 'RED' ? 'Rossa' : 'Blu'
                  } per questa partita: solo il tuo telefono vedrà i colori segreti dei 25 fascicoli.`
                : "Questa vista svela i timbri segreti di tutti i 25 fascicoli, inclusa la posizione dell'Assassino. Assicurati che gli altri giocatori non guardino il tuo schermo!"}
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
                  if (isOnline) {
                    void handleClaimOnlineSpymaster();
                  } else {
                    tabletopSound.playCardFlip();
                    setLocalSpymasterView(true);
                    setConfirmSpymasterModal(false);
                  }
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
              {isHost && (
                <button
                  onClick={resetGame}
                  className="flex-1 py-2.5 px-4 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
                >
                  Nuova Missione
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
