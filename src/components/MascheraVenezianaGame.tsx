import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  RotateCcw,
  Clock,
  Vote,
  Trophy,
  HelpCircle,
  Wifi,
  Shield,
  MapPin,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';
import { OnlineRoomDoc, OnlineSecretDoc } from '../services/roomService';
import { MobileCollapsible } from './MobileCollapsible';

interface MascheraVenezianaGameProps {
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

type MascheraPhase = 'SETUP' | 'REVEAL' | 'DISCUSS' | 'VOTE' | 'RESULT';

interface VenetianLocation {
  name: string;
  hint: string;
  roles: string[];
}

// Strictly 10 top-level keys (well below Firestore 30-key limit)
interface MascheraOnlineState {
  kind: 'MASCHERA_VENEZIANA';
  phase: MascheraPhase;
  secretSalt: string;
  locationDigest: string;
  infiltratorDigest: string;
  revealedLocation: string;
  revealedInfiltrator: string;
  votes: Record<string, string>;
  resultTitle: string;
  resultSummary: string;
}

// Deterministic FNV-1a salted digest so any phone can verify votes/location guesses without exposing plaintext secrets in gameState
function saltedDigest(salt: string, value: string): string {
  const input = `${salt}::${value}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const VenetianMaskEmblemSvg: React.FC<{ isInfiltrator?: boolean }> = ({ isInfiltrator }) => (
  <svg
    viewBox="0 0 120 64"
    className="w-24 h-14 mx-auto drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="goldMaskGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="50%" stopColor="#d97706" />
        <stop offset="100%" stopColor="#78350f" />
      </linearGradient>
      <linearGradient id="crimsonMaskGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fca5a5" />
        <stop offset="50%" stopColor="#dc2626" />
        <stop offset="100%" stopColor="#7f1d1d" />
      </linearGradient>
    </defs>
    <path
      d="M12 30 C16 12, 42 10, 60 22 C78 10, 104 12, 108 30 C110 44, 90 54, 74 48 C66 45, 63 38, 60 38 C57 38, 54 45, 46 48 C30 54, 10 44, 12 30 Z"
      fill={isInfiltrator ? 'url(#crimsonMaskGrad)' : 'url(#goldMaskGrad)'}
      stroke="#fef3c7"
      strokeWidth="2"
    />
    <ellipse cx="38" cy="31" rx="11" ry="6" fill="#0c0a09" stroke="#fde68a" strokeWidth="1.2" />
    <ellipse cx="82" cy="31" rx="11" ry="6" fill="#0c0a09" stroke="#fde68a" strokeWidth="1.2" />
    <polygon points="60,12 65,22 60,28 55,22" fill="#fef3c7" />
  </svg>
);

const VENETIAN_LOCATIONS: VenetianLocation[] = [
  {
    name: 'Palazzo Ducale',
    hint: 'Sale affrescate e consiglio della Serenissima',
    roles: ['Doge', 'Senatore', 'Inquisitore', 'Archivista', 'Guardia del Palazzo', 'Ambasciatore', 'Pittore di Corte', 'Paggio'],
  },
  {
    name: 'Caffè Florian',
    hint: 'Tavolini di velluto sotto i portici di Piazza San Marco',
    roles: ['Cameriere in Livrea', 'Poeta', 'Nobile Veneziana', 'Viaggiatore Straniero', 'Violinista', 'Pasticcere', 'Mercante di Spezie', 'Critico Teatrale'],
  },
  {
    name: 'Teatro La Fenice',
    hint: 'Palchi dorati, sipario cremisi e prove d’opera',
    roles: ['Soprano', 'Direttore d’Orchestra', 'Scenografo', 'Suggeritore', 'Sarta di Scena', 'Spettatore del Palco', 'Tenore', 'Bigliettaio'],
  },
  {
    name: 'Isola di Murano',
    hint: 'Fornaci ardenti e soffiatori di cristallo',
    roles: ['Maestro Vetraio', 'Apprendista', 'Collezionista d’Arte', 'Mercante Olandese', 'Barcaiolo', 'Incisore', 'Mercante di Seta', 'Curioso'],
  },
  {
    name: 'Arsenale di Venezia',
    hint: 'Cantieri navali segreti e galee pronte al varo',
    roles: ['Ammiraglio', 'Carpentiere Navale', 'Cartografo', 'Fabbro', 'Capitano di Galea', 'Tesoriere', 'Sentinella', 'Mozzo'],
  },
  {
    name: 'Ponte di Rialto',
    hint: 'Botteghe di orafi e mercato affollato sul Canal Grande',
    roles: ['Orafo', 'Gondoliere', 'Banchiere', 'Speziale', 'Fruttivendolo', 'Banditore', 'Pellegrino', 'Sarto'],
  },
  {
    name: 'Biblioteca Marciana',
    hint: 'Antichi manoscritti miniati e mappe celesti',
    roles: ['Bibliotecario', 'Filosofo', 'Astronomo', 'Copista', 'Cardinale', 'Studente Padovano', 'Restauratore', 'Alchimista'],
  },
  {
    name: 'Isola di Burano',
    hint: 'Case dai colori vivaci e merletti preziosi',
    roles: ['Merlettaia', 'Pescatore', 'Fornaio di Bussolai', 'Pittore di Paesaggi', 'Traghettatore', 'Mercante di Tessuti', 'Locandiere', 'Viaggiatrice'],
  },
];

const ICEBREAKER_QUESTIONS = [
  'Che cosa senti o vedi guardando fuori dalla finestra di questo luogo?',
  'Quanto spesso una persona comune di Venezia può entrare qui?',
  'Che tipo di abito o maschera conviene indossare oggi in questo posto?',
  'Quale rumore caratteristico domina l’atmosfera intorno a noi?',
  'Se dovessi nascondere una lettera segreta qui, dove la metteresti?',
  'A che ora del giorno questo posto è più affollato?',
];

interface LocalSecretCard {
  isInfiltrator: boolean;
  locationName: string;
  roleTitle: string;
}

export const MascheraVenezianaGame: React.FC<MascheraVenezianaGameProps> = ({
  players: rawPlayers,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  mySecret,
  onPushGameState,
  onMutateGameState,
  onDealSecret,
}) => {
  const isOnline = Boolean(onlineRoom && (onPushGameState || onMutateGameState) && onDealSecret);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  // Regola 1 Telefono = 1 Singolo Giocatore Umano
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

  const [phase, setPhase] = useState<MascheraPhase>('SETUP');
  const [locationName, setLocationName] = useState<string>(VENETIAN_LOCATIONS[0].name);
  const [infiltratorUid, setInfiltratorUid] = useState<string>('');
  const [secretSalt, setSecretSalt] = useState<string>('');
  const [locationDigest, setLocationDigest] = useState<string>('');
  const [infiltratorDigest, setInfiltratorDigest] = useState<string>('');
  const [localSecrets, setLocalSecrets] = useState<Record<string, LocalSecretCard>>({});
  const [isPeekingMyScroll, setIsPeekingMyScroll] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(240);
  const [questionIdx, setQuestionIdx] = useState<number>(0);
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [resultTitle, setResultTitle] = useState<string>('');
  const [resultSummary, setResultSummary] = useState<string>('');
  const [showGuessLocationModal, setShowGuessLocationModal] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const myPlayer = useMemo(
    () => (myPhonePlayerId ? players.find((p) => p.id === myPhonePlayerId) || null : null),
    [players, myPhonePlayerId]
  );

  const onlineMyCard =
    mySecret?.gameType === 'MASCHERA_VENEZIANA'
      ? (mySecret.payload as unknown as LocalSecretCard)
      : null;

  // Strictly ONLY this phone owner's personal scroll (online or local)
  const mySecretCard: LocalSecretCard | null = isOnline
    ? onlineMyCard
    : myPlayer
    ? localSecrets[myPlayer.id] || null
    : null;

  const commitOnlineState = useCallback(
    async (next: MascheraOnlineState) => {
      if (!isOnline) return;
      if (onMutateGameState) {
        await onMutateGameState(() => next as unknown as Record<string, unknown>);
      } else if (onPushGameState) {
        await onPushGameState(next as unknown as Record<string, unknown>);
      }
    },
    [isOnline, onMutateGameState, onPushGameState]
  );

  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as Partial<MascheraOnlineState>;
    if (gs.kind !== 'MASCHERA_VENEZIANA') return;
    if (gs.phase) setPhase(gs.phase);
    if (typeof gs.secretSalt === 'string') setSecretSalt(gs.secretSalt);
    if (typeof gs.locationDigest === 'string') setLocationDigest(gs.locationDigest);
    if (typeof gs.infiltratorDigest === 'string') setInfiltratorDigest(gs.infiltratorDigest);
    if (gs.revealedLocation) setLocationName(gs.revealedLocation);
    if (gs.revealedInfiltrator) setInfiltratorUid(gs.revealedInfiltrator);
    if (gs.votes) setVotes(gs.votes);
    if (typeof gs.resultTitle === 'string') setResultTitle(gs.resultTitle);
    if (typeof gs.resultSummary === 'string') setResultSummary(gs.resultSummary);
  }, [isOnline, onlineRoom?.gameState]);

  useEffect(() => {
    if (phase !== 'DISCUSS' || secondsLeft <= 0) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s === 1) {
          tabletopSound.playBellChime();
          return 0;
        }
        return Math.max(0, s - 1);
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase, secondsLeft]);

  const startNewMasquerade = async () => {
    if (players.length < 3) return;
    tabletopSound.playBellChime();

    const chosenLoc = VENETIAN_LOCATIONS[Math.floor(Math.random() * VENETIAN_LOCATIONS.length)];
    const infPlayer = players[Math.floor(Math.random() * players.length)];
    // Fisher-Yates shuffle (unbiased)
    const shuffledRoles = [...chosenLoc.roles];
    for (let i = shuffledRoles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledRoles[i], shuffledRoles[j]] = [shuffledRoles[j], shuffledRoles[i]];
    }
    const salt = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const locHash = saltedDigest(salt, chosenLoc.name);
    const infHash = saltedDigest(salt, infPlayer.id);

    const secretsMap: Record<string, LocalSecretCard> = {};
    players.forEach((p, idx) => {
      const isInf = p.id === infPlayer.id;
      secretsMap[p.id] = {
        isInfiltrator: isInf,
        locationName: isInf ? 'SCONOSCIUTO' : chosenLoc.name,
        roleTitle: isInf ? 'Maschera Infiltrata' : shuffledRoles[idx % shuffledRoles.length],
      };
    });

    setLocationName(chosenLoc.name);
    setInfiltratorUid(infPlayer.id);
    setSecretSalt(salt);
    setLocationDigest(locHash);
    setInfiltratorDigest(infHash);
    setLocalSecrets(secretsMap);
    setIsPeekingMyScroll(false);
    setSecondsLeft(240);
    setVotes({});
    setResultTitle('');
    setResultSummary('');

    if (isOnline && onDealSecret) {
      await Promise.all(
        players.map((p) => {
          const card = secretsMap[p.id];
          return onDealSecret(p.id, {
            isInfiltrator: card.isInfiltrator,
            locationName: card.locationName,
            roleTitle: card.roleTitle,
          });
        })
      );
      setPhase('DISCUSS');
      await commitOnlineState({
        kind: 'MASCHERA_VENEZIANA',
        phase: 'DISCUSS',
        secretSalt: salt,
        locationDigest: locHash,
        infiltratorDigest: infHash,
        revealedLocation: '',
        revealedInfiltrator: '',
        votes: {},
        resultTitle: '',
        resultSummary: '',
      });
    } else {
      // Regola 1 Telefono = 1 Giocatore: vai subito alla fase DISCUSS mostrando solo la tua pergamena
      setPhase('DISCUSS');
    }
  };

  const buildVoteResolution = useCallback(
    (
      finalVotes: Record<string, string>,
      salt: string,
      locHash: string,
      infHash: string
    ): {
      caught: boolean;
      trueInfPlayer: TablePlayer | undefined;
      resolvedLocation: string;
      title: string;
      summary: string;
    } => {
      const counts: Record<string, number> = {};
      Object.values(finalVotes).forEach((targetId) => {
        counts[targetId] = (counts[targetId] || 0) + 1;
      });

      let topTargetId = players[0]?.id || '';
      let maxVotes = 0;
      Object.entries(counts).forEach(([pid, count]) => {
        if (count > maxVotes) {
          maxVotes = count;
          topTargetId = pid;
        }
      });
      const tiedIds = Object.entries(counts)
        .filter(([, count]) => count === maxVotes && maxVotes > 0)
        .map(([pid]) => pid);
      const isTie = tiedIds.length !== 1 || maxVotes <= 0;

      const accused = players.find((p) => p.id === topTargetId);
      const trueInfPlayer = isOnline
        ? players.find((p) => saltedDigest(salt, p.id) === infHash)
        : players.find((p) => p.id === infiltratorUid);
      const resolvedLocation = isOnline
        ? VENETIAN_LOCATIONS.find((l) => saltedDigest(salt, l.name) === locHash)?.name || locationName
        : locationName;

      const caught = !isTie && Boolean(trueInfPlayer && topTargetId === trueInfPlayer.id);

      const tiedNames = tiedIds
        .map((id) => players.find((p) => p.id === id)?.name || id)
        .join(' e ');

      const title = caught
        ? 'Infiltrato Smascherato! Vincono i Cittadini'
        : isTie
        ? `Pareggio nel Consiglio! La Maschera (${trueInfPlayer?.name || 'Ignota'}) sfugge!`
        : `La Maschera Infiltrata (${trueInfPlayer?.name || 'Ignota'}) è sfuggita!`;

      const summary = caught
        ? `Il consiglio ha accusato ${accused?.name} con ${maxVotes} voti. Era davvero l'infiltrato! Il luogo segreto era ${resolvedLocation}.`
        : isTie
        ? `Voto in parità (${maxVotes} voti a testa tra ${tiedNames}): nessuna maggioranza raggiunta. Il vero infiltrato era ${trueInfPlayer?.name} e il luogo segreto era ${resolvedLocation}.`
        : `Avete accusato l'innocente ${accused?.name}. Il vero infiltrato era ${trueInfPlayer?.name} e il luogo segreto era ${resolvedLocation}.`;

      return { caught, trueInfPlayer, resolvedLocation, title, summary };
    },
    [players, isOnline, infiltratorUid, locationName]
  );

  const resolveVotesManualOrLocal = useCallback(
    async (finalVotes: Record<string, string>) => {
      const res = buildVoteResolution(finalVotes, secretSalt, locationDigest, infiltratorDigest);
      tabletopSound.playPrizeFanfare();
      setResultTitle(res.title);
      setResultSummary(res.summary);
      setLocationName(res.resolvedLocation);
      if (res.trueInfPlayer) setInfiltratorUid(res.trueInfPlayer.id);
      setPhase('RESULT');

      if (!res.caught && res.trueInfPlayer) {
        onRecordWin(res.trueInfPlayer.id);
      } else if (res.caught) {
        const citizen = players.find((p) => p.id !== res.trueInfPlayer?.id);
        if (citizen) onRecordWin(citizen.id);
      }

      if (isOnline) {
        await commitOnlineState({
          kind: 'MASCHERA_VENEZIANA',
          phase: 'RESULT',
          secretSalt,
          locationDigest,
          infiltratorDigest,
          revealedLocation: res.resolvedLocation,
          revealedInfiltrator: res.trueInfPlayer?.id || '',
          votes: finalVotes,
          resultTitle: res.title,
          resultSummary: res.summary,
        });
      }
    },
    [
      buildVoteResolution,
      secretSalt,
      locationDigest,
      infiltratorDigest,
      onRecordWin,
      players,
      isOnline,
      commitOnlineState,
    ]
  );

  const handleCastVote = async (suspectedId: string) => {
    tabletopSound.playTokenPlace();
    if (isOnline && currentUid && onMutateGameState) {
      let winnerToRecord: string | null = null;
      await onMutateGameState((cur) => {
        const gs = cur as Partial<MascheraOnlineState>;
        if (gs.kind !== 'MASCHERA_VENEZIANA' || gs.phase !== 'VOTE') return null;
        const nextVotes = { ...(gs.votes || {}), [currentUid]: suspectedId };
        const salt = gs.secretSalt || secretSalt;
        const locHash = gs.locationDigest || locationDigest;
        const infHash = gs.infiltratorDigest || infiltratorDigest;

        // Auto-resolve atomically as soon as every connected phone has voted!
        if (Object.keys(nextVotes).length >= players.length) {
          const res = buildVoteResolution(nextVotes, salt, locHash, infHash);
          winnerToRecord = !res.caught
            ? res.trueInfPlayer?.id || null
            : players.find((p) => p.id !== res.trueInfPlayer?.id)?.id || null;
          return {
            kind: 'MASCHERA_VENEZIANA',
            phase: 'RESULT',
            secretSalt: salt,
            locationDigest: locHash,
            infiltratorDigest: infHash,
            revealedLocation: res.resolvedLocation,
            revealedInfiltrator: res.trueInfPlayer?.id || '',
            votes: nextVotes,
            resultTitle: res.title,
            resultSummary: res.summary,
          };
        }

        return {
          ...gs,
          votes: nextVotes,
        };
      });

      if (winnerToRecord) {
        tabletopSound.playPrizeFanfare();
        onRecordWin(winnerToRecord);
      }
      return;
    }

    // Modalità 1 Telefono = 1 Giocatore Umano vs Automa CPU:
    // Il proprietario del telefono esprime il suo singolo voto, gli Automa CPU votano in automatico.
    const humanId = myPlayer?.id || players[0]?.id || 'p1';
    const nextVotes: Record<string, string> = { ...votes, [humanId]: suspectedId };
    players.forEach((p, idx) => {
      if (p.id === humanId) return;
      const candidates = players.filter((c) => c.id !== p.id);
      if (candidates.length === 0) return;
      const botIsInf = p.id === infiltratorUid;
      const hashNum = parseInt(saltedDigest(secretSalt, `${p.id}-${idx}`), 16) || idx;
      // I cittadini CPU sospettano l'infiltrato ~50% delle volte, altrimenti variano sospettato in base al round
      if (!botIsInf && hashNum % 2 === 0 && infiltratorUid) {
        nextVotes[p.id] = infiltratorUid;
      } else {
        nextVotes[p.id] = candidates[hashNum % candidates.length].id;
      }
    });
    setVotes(nextVotes);
    await resolveVotesManualOrLocal(nextVotes);
  };

  const handleInfiltratorLocationGuess = async (guessedLocation: string) => {
    setShowGuessLocationModal(false);

    const resolvedLocation = isOnline
      ? VENETIAN_LOCATIONS.find((l) => saltedDigest(secretSalt, l.name) === locationDigest)?.name ||
        locationName
      : locationName;
    const trueInfPlayer = isOnline
      ? players.find((p) => saltedDigest(secretSalt, p.id) === infiltratorDigest) || myPlayer
      : players.find((p) => p.id === infiltratorUid);

    const correct = isOnline
      ? saltedDigest(secretSalt, guessedLocation) === locationDigest
      : guessedLocation === locationName;

    tabletopSound.playPrizeFanfare();
    const title = correct
      ? `Colpo da Maestro! Vince l'Infiltrato (${trueInfPlayer?.name || 'Maschera'})`
      : 'Tentativo Fallito! Vincono i Cittadini';
    const summary = correct
      ? `L'infiltrato ha indovinato il luogo segreto: ${resolvedLocation}!`
      : `L'infiltrato ha indicato "${guessedLocation}", ma il luogo segreto era ${resolvedLocation}.`;

    setLocationName(resolvedLocation);
    if (trueInfPlayer) setInfiltratorUid(trueInfPlayer.id);
    setResultTitle(title);
    setResultSummary(summary);
    setPhase('RESULT');

    if (correct && trueInfPlayer) {
      onRecordWin(trueInfPlayer.id);
    } else if (!correct) {
      const citizen = players.find((p) => p.id !== trueInfPlayer?.id);
      if (citizen) onRecordWin(citizen.id);
    }

    if (isOnline) {
      await commitOnlineState({
        kind: 'MASCHERA_VENEZIANA',
        phase: 'RESULT',
        secretSalt,
        locationDigest,
        infiltratorDigest,
        revealedLocation: resolvedLocation,
        revealedInfiltrator: trueInfPlayer?.id || '',
        votes,
        resultTitle: title,
        resultSummary: summary,
      });
    }
  };

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-[1160px] mx-auto px-2 sm:px-6 py-2 sm:py-6 space-y-2.5 sm:space-y-5">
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
              <h1 className="text-base sm:text-2xl font-display font-bold text-stone-100 truncate">
                Maschera Veneziana
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono-num text-emerald-400 shrink-0">
                  <Wifi className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">Live </span>{onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="hidden sm:block text-xs text-stone-400 mt-0.5">
              {players.length} Invitati · Ogni telefono legge solo la propria pergamena · 1 Infiltrato Mascherato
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

          {isHost && phase !== 'SETUP' && (
            <button
              onClick={startNewMasquerade}
              className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
              aria-label="Nuovo Ballo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nuovo Ballo</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Phone Identity Bar (1 Singolo Giocatore per Telefono) */}
      {myPlayer && phase !== 'SETUP' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl bg-[#161c18] border border-stone-800 text-[11px] sm:text-xs">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 text-stone-200">
            <span className="font-semibold text-stone-100">
              {myPlayer.name} <span className="hidden sm:inline">(Questo Telefono)</span>
            </span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="text-amber-300">
              {mySecretCard
                ? 'Pergamena privata sigillata'
                : 'In attesa pergamena...'}
            </span>
          </div>
          <span className="font-mono-num font-bold text-stone-300">
            {phase === 'DISCUSS'
              ? 'INTERROGATORIO'
              : phase === 'VOTE'
              ? `VOTO (${Object.keys(votes).length}/${players.length})`
              : 'VERDETTO'}
          </span>
        </div>
      )}

      {/* PHASE 1: SETUP */}
      {phase === 'SETUP' && (
        <div className="rounded-2xl wood-walnut-frame p-4 sm:p-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="text-[11px] sm:text-xs font-mono-num font-bold text-amber-400">
                PERGAMENE SEGRETE &amp; DEDUZIONE SOCIALE
              </div>
              <h2 className="text-xl sm:text-3xl font-display font-bold text-stone-100">
                Chi nasconde la Maschera dell&apos;Infiltrato?
              </h2>
              <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                Ogni invitato riceve sul proprio telefono una pergamena dorata con il nome di un celebre <strong>luogo veneziano</strong> e il proprio ruolo a corte, tranne un giocatore sorteggiato in segreto: la <strong>Maschera Infiltrata</strong>. Ponete domande sottili a turno: i cittadini devono smascherare l&apos;infiltrato al voto del Consiglio!
              </p>
            </div>
            <div className="hidden sm:block shrink-0">
              <VenetianMaskEmblemSvg />
            </div>
          </div>

          {players.length < 3 ? (
            <div className="p-4 rounded-lg bg-amber-950/35 border border-amber-500/50 text-xs text-amber-200">
              Servono almeno <strong>3 giocatori</strong> per iniziare Maschera Veneziana. Torna al salotto per aggiungere un altro partecipante o invitare amici nella stanza online.
            </div>
          ) : (
            <div className="space-y-4">
              {isHost ? (
                <button
                  onClick={startNewMasquerade}
                  className="w-full sm:w-auto min-h-[48px] px-6 py-3.5 rounded-lg brass-plaque font-bold text-sm transition-all active:scale-[0.98] cursor-pointer"
                >
                  Sigilla e Distribuisci le Maschere ({players.length} Invitati)
                </button>
              ) : (
                <div className="p-4 rounded-lg bg-[#121a16] border border-stone-800 text-xs text-stone-300">
                  In attesa che il Doge organizzatore (<strong>{onlineRoom?.hostName}</strong>) distribuisca le pergamene segrete sui telefoni...
                </div>
              )}

              <MobileCollapsible
                title="8 Luoghi Possibili della Serenissima"
                summary="Palazzo Ducale, Caffè Florian, La Fenice… · Tocca per sfogliare"
                icon={<MapPin className="w-4 h-4 text-amber-400" />}
                defaultOpen={false}
                alwaysOpenOn="md"
                className="rounded-xl bg-[#14100d]/70 border border-stone-800"
                bodyClassName="px-3 pb-3.5 sm:px-4 sm:pb-4"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 pt-1">
                  {VENETIAN_LOCATIONS.map((loc) => (
                    <div
                      key={loc.name}
                      className="p-2.5 sm:p-3.5 rounded-lg parchment-surface text-xs"
                    >
                      <div className="font-display font-bold text-amber-200 text-xs sm:text-sm">
                        {loc.name}
                      </div>
                      <div className="text-stone-400 mt-0.5 text-[11px] leading-snug">
                        {loc.hint}
                      </div>
                    </div>
                  ))}
                </div>
              </MobileCollapsible>
            </div>
          )}
        </div>
      )}

      {/* PHASE 3: DISCUSSION & INTERROGATION (1 Giocatore per Telefono) */}
      {phase === 'DISCUSS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          {/* Phone Private Card Drawer */}
          <div className="lg:col-span-5 space-y-3 sm:space-y-4">
            <div className="rounded-xl wood-walnut-frame p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-display font-semibold text-stone-100">
                  Clessidra del Consiglio
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-lg font-mono-num font-bold ${
                    secondsLeft === 0 ? 'text-red-400 animate-pulse' : 'text-amber-400'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  {formatClock(secondsLeft)}
                </span>
              </div>
              {secondsLeft === 0 && (
                <div className="px-3 py-2 rounded-lg bg-red-950/60 border border-red-600/60 text-xs font-semibold text-red-200 text-center">
                  Tempo scaduto! Passate subito al Consiglio dei Voti per smascherare l&apos;infiltrato.
                </div>
              )}

              {/* Personal Phone Secret Scroll Viewer (Strictly only myPlayer's card) */}
              {mySecretCard && (
                <div className="pt-3 border-t border-stone-800 space-y-3">
                  <button
                    onClick={() => {
                      tabletopSound.playCardFlip();
                      setIsPeekingMyScroll((v) => !v);
                    }}
                    className="w-full flex items-center justify-center gap-2 min-h-[46px] py-2.5 px-4 rounded-lg bg-stone-900 border border-amber-500/60 text-xs font-semibold text-amber-300 active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    {isPeekingMyScroll ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    <span>
                      {isPeekingMyScroll ? 'Riponi la Mia Pergamena Segreta' : 'Apri la Mia Pergamena Segreta'}
                    </span>
                  </button>
                  {isPeekingMyScroll && (
                    <div
                      className={`p-4 rounded-lg border-2 text-xs space-y-2 animate-card-reveal ${
                        mySecretCard.isInfiltrator
                          ? 'bg-red-950/60 border-red-500/70 text-red-100'
                          : 'parchment-surface border-amber-400/70 text-amber-100'
                      }`}
                    >
                      <VenetianMaskEmblemSvg isInfiltrator={mySecretCard.isInfiltrator} />
                      <div className="font-display font-bold text-base text-center">
                        {mySecretCard.isInfiltrator
                          ? 'Sei la Maschera Infiltrata!'
                          : `Luogo: ${mySecretCard.locationName}`}
                      </div>
                      <div className="text-center">
                        Ruolo: <strong>{mySecretCard.roleTitle}</strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Suggested Question Card */}
              <div className="p-3.5 sm:p-4 rounded-lg parchment-surface space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-400">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <HelpCircle className="w-3.5 h-3.5" />
                    Domanda del Salotto
                  </span>
                  <button
                    onClick={() => setQuestionIdx((i) => (i + 1) % ICEBREAKER_QUESTIONS.length)}
                    className="underline text-stone-300 hover:text-amber-300 py-1 cursor-pointer"
                  >
                    Cambia
                  </button>
                </div>
                <p className="text-sm text-stone-100 italic leading-relaxed">
                  &ldquo;{ICEBREAKER_QUESTIONS[questionIdx]}&rdquo;
                </p>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                {(isHost || !isOnline) ? (
                  <button
                    onClick={() => {
                      tabletopSound.playBellChime();
                      setPhase('VOTE');
                      if (isOnline) {
                        void commitOnlineState({
                          kind: 'MASCHERA_VENEZIANA',
                          phase: 'VOTE',
                          secretSalt,
                          locationDigest,
                          infiltratorDigest,
                          revealedLocation: '',
                          revealedInfiltrator: '',
                          votes: {},
                          resultTitle: '',
                          resultSummary: '',
                        });
                      }
                    }}
                    className="w-full flex items-center justify-center gap-2 min-h-[46px] py-3 px-4 rounded-lg brass-plaque font-bold text-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <Vote className="w-4 h-4" />
                    <span>Convoca il Voto del Consiglio</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-lg bg-[#14100d] border border-stone-800 text-[11px] text-stone-400 text-center">
                    Quando siete pronti, l&apos;organizzatore ({onlineRoom?.hostName}) convoca il voto su tutti i telefoni.
                  </div>
                )}

                {/* ONLY if this phone's owner is the Infiltrator do they see the location-guess coup button! */}
                {mySecretCard?.isInfiltrator && (
                  <button
                    onClick={() => setShowGuessLocationModal(true)}
                    className="w-full flex items-center justify-center gap-2 min-h-[46px] py-2.5 px-4 rounded-lg bg-red-950/60 hover:bg-red-900/75 border border-red-600/60 text-red-200 font-semibold text-xs transition-colors active:scale-[0.98] cursor-pointer"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>Colpo di Scena Infiltrato: Svela il Luogo!</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* All Possible Locations Reference Sheet (Expandable on mobile) */}
          <MobileCollapsible
            title="Atlante degli 8 Luoghi della Serenissima"
            summary="8 palazzi veneziani · Tocca per consultare durante l'interrogatorio"
            icon={<MapPin className="w-4 h-4 text-amber-400" />}
            defaultOpen={false}
            alwaysOpenOn="lg"
            className="lg:col-span-7 rounded-xl wood-walnut-frame"
            bodyClassName="px-3.5 pb-4 sm:px-5 sm:pb-5 space-y-3"
          >
            <p className="text-xs text-stone-400">
              Consultabile da tutti gli invitati durante l&apos;interrogatorio per calibrare indizi e bluff.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {VENETIAN_LOCATIONS.map((loc) => (
                <div
                  key={loc.name}
                  className="p-2.5 sm:p-3.5 rounded-lg parchment-surface space-y-1"
                >
                  <div className="text-xs sm:text-sm font-display font-bold text-amber-200">
                    {loc.name}
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-300 leading-snug">
                    {loc.hint}
                  </div>
                </div>
              ))}
            </div>
          </MobileCollapsible>
        </div>
      )}

      {/* PHASE 4: GROUP VOTING */}
      {phase === 'VOTE' && (
        <div className="max-w-xl mx-auto rounded-2xl wood-walnut-frame p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-1">
            <div className="text-xs font-mono-num text-amber-400 font-bold">
              SCRUTINIO SEGRETO DEL CONSIGLIO ({Object.keys(votes).length}/{players.length} voti)
            </div>
            <h2 className="text-2xl font-display font-bold text-stone-100">
              Vota dal tuo telefono ({myPlayer?.name}): chi è la Maschera Infiltrata?
            </h2>
          </div>

          {isOnline && currentUid && votes[currentUid] ? (
            <div className="p-4 rounded-xl parchment-surface text-center space-y-3">
              <p className="text-sm text-stone-200">
                Il tuo sigillo di voto è nell&apos;urna. In attesa degli altri telefoni ({Object.keys(votes).length}/{players.length})...
              </p>
              {isHost && (
                <button
                  onClick={() => void resolveVotesManualOrLocal(votes)}
                  className="px-4 py-2 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
                >
                  Apri l&apos;Urna Ora e Proclama l&apos;Esito
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => void handleCastVote(p.id)}
                  className="flex items-center justify-between min-h-[52px] p-3.5 sm:p-4 rounded-xl parchment-surface hover:border-amber-400 active:scale-[0.98] text-left transition-all cursor-pointer"
                >
                  <span className="font-semibold text-stone-100 text-sm">
                    {p.name}
                    {isOnline && p.id === currentUid ? ' (Tu)' : ''}
                  </span>
                  <Shield className="w-4 h-4 text-amber-400" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PHASE 5: RESULT */}
      {phase === 'RESULT' && (
        <div className="max-w-lg mx-auto rounded-2xl wood-walnut-frame p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <VenetianMaskEmblemSvg />
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h2 className="text-2xl font-display font-bold text-amber-300">{resultTitle}</h2>
          <p className="text-sm text-stone-200 leading-relaxed">{resultSummary}</p>
          <div className="flex items-center gap-3 pt-2">
            {isHost && (
              <button
                onClick={startNewMasquerade}
                className="flex-1 py-3 px-4 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
              >
                Nuovo Ballo in Maschera
              </button>
            )}
            <button
              onClick={onBackToLobby}
              className="flex-1 py-3 px-4 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium text-xs cursor-pointer"
            >
              Torna al Salotto
            </button>
          </div>
        </div>
      )}

      {/* Modal for Infiltrator Guessing Secret Location */}
      {showGuessLocationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl wood-walnut-frame p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-stone-100">
              Rivela il Luogo Segreto (Solo Infiltrato)
            </h3>
            <p className="text-xs text-stone-400">
              Se indovini il luogo esatto vinci subito la partita; se sbagli vincono i cittadini!
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {VENETIAN_LOCATIONS.map((loc) => (
                <button
                  key={loc.name}
                  onClick={() => void handleInfiltratorLocationGuess(loc.name)}
                  className="p-3 rounded-lg parchment-surface hover:bg-amber-500 hover:text-stone-950 text-xs font-semibold text-stone-100 transition-colors cursor-pointer"
                >
                  {loc.name}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowGuessLocationModal(false)}
              className="w-full py-2 rounded-lg bg-stone-800 text-stone-300 text-xs cursor-pointer"
            >
              Annulla
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
