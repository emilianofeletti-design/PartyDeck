import React, { useState, useEffect, useCallback } from 'react';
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

interface MascheraVenezianaGameProps {
  players: TablePlayer[];
  onBackToLobby: () => void;
  onRecordWin: (playerId: string) => void;
  onlineRoom?: OnlineRoomDoc | null;
  currentUid?: string | null;
  mySecret?: OnlineSecretDoc | null;
  onPushGameState?: (state: Record<string, unknown>) => Promise<void>;
  onDealSecret?: (targetUid: string, payload: Record<string, unknown>) => Promise<void>;
}

type MascheraPhase = 'SETUP' | 'REVEAL' | 'DISCUSS' | 'VOTE' | 'RESULT';

interface VenetianLocation {
  name: string;
  hint: string;
  roles: string[];
}

// Maschera Veneziana Dorata in Filigrana SVG + Sigillo di Ceralacca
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
    {/* Sagoma Colombina Veneziana */}
    <path
      d="M12 30 C16 12, 42 10, 60 22 C78 10, 104 12, 108 30 C110 44, 90 54, 74 48 C66 45, 63 38, 60 38 C57 38, 54 45, 46 48 C30 54, 10 44, 12 30 Z"
      fill={isInfiltrator ? 'url(#crimsonMaskGrad)' : 'url(#goldMaskGrad)'}
      stroke="#fef3c7"
      strokeWidth="2"
    />
    {/* Aperture occhi a mandorla */}
    <ellipse cx="38" cy="31" rx="11" ry="6" fill="#0c0a09" stroke="#fde68a" strokeWidth="1.2" />
    <ellipse cx="82" cy="31" rx="11" ry="6" fill="#0c0a09" stroke="#fde68a" strokeWidth="1.2" />
    {/* Fregio centrale sulla fronte */}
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
  players,
  onBackToLobby,
  onRecordWin,
  onlineRoom,
  currentUid,
  mySecret,
  onPushGameState,
  onDealSecret,
}) => {
  const isOnline = Boolean(onlineRoom && onPushGameState && onDealSecret);
  const isHost = !isOnline || onlineRoom?.hostUid === currentUid;

  const [phase, setPhase] = useState<MascheraPhase>('SETUP');
  const [locationName, setLocationName] = useState<string>(VENETIAN_LOCATIONS[0].name);
  const [infiltratorUid, setInfiltratorUid] = useState<string>('');
  const [localSecrets, setLocalSecrets] = useState<Record<string, LocalSecretCard>>({});
  const [revealIndex, setRevealIndex] = useState<number>(0);
  const [isPeekingLocal, setIsPeekingLocal] = useState<boolean>(false);
  const [isPeekingOnline, setIsPeekingOnline] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(240);
  const [questionIdx, setQuestionIdx] = useState<number>(0);
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [localVoterIdx, setLocalVoterIdx] = useState<number>(0);
  const [resultTitle, setResultTitle] = useState<string>('');
  const [resultSummary, setResultSummary] = useState<string>('');
  const [showGuessLocationModal, setShowGuessLocationModal] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => tabletopSound.isMuted());

  useEffect(() => {
    return tabletopSound.subscribe(setMuted);
  }, []);

  const pushState = useCallback(
    async (
      nextPhase: MascheraPhase,
      nextLocName: string,
      nextInfiltratorUid: string,
      nextVotes: Record<string, string>,
      nextResultTitle: string,
      nextResultSummary: string
    ) => {
      if (!isOnline || !onPushGameState) return;
      await onPushGameState({
        kind: 'MASCHERA_VENEZIANA',
        phase: nextPhase,
        revealedLocation: nextPhase === 'RESULT' ? nextLocName : '',
        revealedInfiltrator: nextPhase === 'RESULT' ? nextInfiltratorUid : '',
        votes: nextVotes,
        resultTitle: nextResultTitle,
        resultSummary: nextResultSummary,
      });
    },
    [isOnline, onPushGameState]
  );

  useEffect(() => {
    if (!isOnline || !onlineRoom?.gameState) return;
    const gs = onlineRoom.gameState as {
      kind?: string;
      phase?: MascheraPhase;
      revealedLocation?: string;
      revealedInfiltrator?: string;
      votes?: Record<string, string>;
      resultTitle?: string;
      resultSummary?: string;
    };
    if (gs.kind !== 'MASCHERA_VENEZIANA') return;
    if (gs.phase) setPhase(gs.phase);
    if (gs.revealedLocation) setLocationName(gs.revealedLocation);
    if (gs.revealedInfiltrator) setInfiltratorUid(gs.revealedInfiltrator);
    if (gs.votes) setVotes(gs.votes);
    if (typeof gs.resultTitle === 'string') setResultTitle(gs.resultTitle);
    if (typeof gs.resultSummary === 'string') setResultSummary(gs.resultSummary);
  }, [isOnline, onlineRoom?.gameState]);

  useEffect(() => {
    if (phase !== 'DISCUSS' || secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [phase, secondsLeft]);

  const startNewMasquerade = async () => {
    if (players.length < 3) return;
    tabletopSound.playBellChime();

    const chosenLoc = VENETIAN_LOCATIONS[Math.floor(Math.random() * VENETIAN_LOCATIONS.length)];
    const infPlayer = players[Math.floor(Math.random() * players.length)];
    const shuffledRoles = [...chosenLoc.roles].sort(() => Math.random() - 0.5);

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
    setLocalSecrets(secretsMap);
    setRevealIndex(0);
    setIsPeekingLocal(false);
    setIsPeekingOnline(false);
    setSecondsLeft(240);
    setVotes({});
    setLocalVoterIdx(0);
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
      await pushState('DISCUSS', chosenLoc.name, infPlayer.id, {}, '', '');
    } else {
      setPhase('REVEAL');
    }
  };

  const resolveVotes = useCallback(
    async (finalVotes: Record<string, string>) => {
      const counts: Record<string, number> = {};
      Object.values(finalVotes).forEach((targetId) => {
        counts[targetId] = (counts[targetId] || 0) + 1;
      });

      let topTargetId = players[0].id;
      let maxVotes = -1;
      Object.entries(counts).forEach(([pid, count]) => {
        if (count > maxVotes) {
          maxVotes = count;
          topTargetId = pid;
        }
      });

      const accused = players.find((p) => p.id === topTargetId);
      const trueInfiltrator = players.find((p) => p.id === infiltratorUid);
      const caught = topTargetId === infiltratorUid;

      tabletopSound.playPrizeFanfare();

      const title = caught
        ? 'Infiltrato Smascherato! Vincono i Cittadini'
        : `La Maschera Infiltrata (${trueInfiltrator?.name}) è sfuggita!`;

      const summary = caught
        ? `Il consiglio ha accusato ${accused?.name} con ${maxVotes} voti. Era davvero l'infiltrato! Il luogo segreto era ${locationName}.`
        : `Avete accusato l'innocente ${accused?.name}. Il vero infiltrato era ${trueInfiltrator?.name} e il luogo segreto era ${locationName}.`;

      setResultTitle(title);
      setResultSummary(summary);
      setPhase('RESULT');

      if (!caught && trueInfiltrator) {
        onRecordWin(trueInfiltrator.id);
      } else if (caught) {
        const citizen = players.find((p) => p.id !== infiltratorUid);
        if (citizen) onRecordWin(citizen.id);
      }

      if (isOnline) {
        await pushState('RESULT', locationName, infiltratorUid, finalVotes, title, summary);
      }
    },
    [players, infiltratorUid, locationName, onRecordWin, isOnline, pushState]
  );

  const handleCastVote = async (suspectedId: string) => {
    tabletopSound.playTokenPlace();
    if (isOnline && currentUid) {
      const nextVotes = { ...votes, [currentUid]: suspectedId };
      setVotes(nextVotes);
      if (Object.keys(nextVotes).length >= players.length && isHost) {
        await resolveVotes(nextVotes);
      } else {
        await pushState('VOTE', locationName, infiltratorUid, nextVotes, '', '');
      }
      return;
    }

    const voter = players[localVoterIdx];
    const nextVotes = { ...votes, [voter.id]: suspectedId };
    setVotes(nextVotes);

    if (localVoterIdx + 1 < players.length) {
      setLocalVoterIdx(localVoterIdx + 1);
    } else {
      await resolveVotes(nextVotes);
    }
  };

  const handleInfiltratorLocationGuess = async (guessedLocation: string) => {
    setShowGuessLocationModal(false);
    const infPlayer = players.find((p) => p.id === infiltratorUid);
    const correct = guessedLocation === locationName;

    tabletopSound.playPrizeFanfare();
    const title = correct
      ? `Colpo da Maestro! Vince l'Infiltrato (${infPlayer?.name || 'Maschera'})`
      : `Tentativo Fallito! Vincono i Cittadini`;
    const summary = correct
      ? `L'infiltrato ha indovinato il luogo segreto: ${locationName}!`
      : `L'infiltrato ha indicato "${guessedLocation}", ma il luogo segreto era ${locationName}.`;

    setResultTitle(title);
    setResultSummary(summary);
    setPhase('RESULT');

    if (correct && infPlayer) {
      onRecordWin(infPlayer.id);
    }
    if (isOnline) {
      await pushState('RESULT', locationName, infiltratorUid, votes, title, summary);
    }
  };

  const onlineMyCard = mySecret?.gameType === 'MASCHERA_VENEZIANA'
    ? (mySecret.payload as unknown as LocalSecretCard)
    : null;

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 space-y-6">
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
                Gran Ballo del Doge
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-stone-100">
                Maschera Veneziana · Ruoli Segreti
              </h1>
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  Live {onlineRoom?.roomId}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {players.length} Invitati · Pergamena Dorata con Sigillo della Serenissima · 1 Infiltrato Mascherato
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMuted(tabletopSound.toggleMute())}
            className="p-2 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
            aria-label={muted ? 'Attiva suoni' : 'Disattiva suoni'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost && phase !== 'SETUP' && (
            <button
              onClick={startNewMasquerade}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-stone-700 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nuovo Ballo</span>
            </button>
          )}
        </div>
      </div>

      {/* PHASE 1: SETUP */}
      {phase === 'SETUP' && (
        <div className="rounded-2xl wood-walnut-frame p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="max-w-2xl space-y-2.5">
              <div className="text-xs font-mono-num font-bold text-amber-400">
                PERGAMENE SEGRETE &amp; DEDUZIONE SOCIALE
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-stone-100">
                Chi nasconde la Maschera dell&apos;Infiltrato?
              </h2>
              <p className="text-sm text-stone-300 leading-relaxed">
                Ogni invitato riceve una pergamena dorata con il nome di un celebre <strong>luogo veneziano</strong> e il proprio ruolo a corte, tranne un giocatore sorteggiato in segreto: la <strong>Maschera Infiltrata</strong>. Ponete domande sottili a turno: i cittadini devono smascherare l&apos;infiltrato al voto del Consiglio!
              </p>
            </div>
            <div className="shrink-0">
              <VenetianMaskEmblemSvg />
            </div>
          </div>

          {players.length < 3 ? (
            <div className="p-4 rounded-lg bg-amber-950/35 border border-amber-500/50 text-xs text-amber-200">
              Servono almeno <strong>3 giocatori</strong> per iniziare Maschera Veneziana. Torna al salotto per aggiungere un altro partecipante o invitare amici nella stanza online.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {VENETIAN_LOCATIONS.map((loc) => (
                  <div
                    key={loc.name}
                    className="p-3.5 rounded-lg parchment-surface text-xs"
                  >
                    <div className="font-display font-bold text-amber-200 text-sm">{loc.name}</div>
                    <div className="text-stone-400 mt-0.5 text-[11px]">{loc.hint}</div>
                  </div>
                ))}
              </div>

              {isHost ? (
                <button
                  onClick={startNewMasquerade}
                  className="px-6 py-3.5 rounded-lg brass-plaque font-bold text-sm transition-all cursor-pointer"
                >
                  Sigilla e Distribuisci le Maschere ({players.length} Invitati)
                </button>
              ) : (
                <div className="p-4 rounded-lg bg-[#121a16] border border-stone-800 text-xs text-stone-300">
                  In attesa che il Doge organizzatore (<strong>{onlineRoom?.hostName}</strong>) distribuisca le pergamene segrete sui telefoni...
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PHASE 2: LOCAL PASS-THE-PHONE SECRET REVEAL */}
      {phase === 'REVEAL' && !isOnline && (
        <div className="max-w-lg mx-auto rounded-2xl wood-walnut-frame p-6 sm:p-8 text-center space-y-5">
          <div className="text-xs font-mono-num text-amber-400 font-bold">
            PERGAMENA SEGRETA {revealIndex + 1} DI {players.length}
          </div>
          <VenetianMaskEmblemSvg />
          <h2 className="text-2xl font-display font-bold text-stone-100">
            Passa il dispositivo a {players[revealIndex]?.name}
          </h2>

          {!isPeekingLocal ? (
            <div className="space-y-4 pt-2">
              <p className="text-xs text-stone-400">
                Assicurati che nessun altro invitato stia sbirciando lo schermo prima di rompere il sigillo.
              </p>
              <button
                onClick={() => {
                  tabletopSound.playCardFlip();
                  setIsPeekingLocal(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl brass-plaque font-bold text-sm cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>Rompi il Sigillo e Leggi la Pergamena</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5 pt-2">
              {(() => {
                const card = localSecrets[players[revealIndex]?.id];
                if (!card) return null;
                return (
                  <div
                    className={`p-6 rounded-xl border-2 text-left space-y-3 animate-card-reveal relative overflow-hidden ${
                      card.isInfiltrator
                        ? 'bg-gradient-to-br from-red-950/90 to-stone-950 border-red-500/80'
                        : 'parchment-surface border-amber-400/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono-num uppercase font-bold text-amber-300">
                        {card.isInfiltrator ? 'SIGILLO CREMISI · INFILTRATO' : 'SIGILLO DEL DOGE · CITTADINO'}
                      </span>
                      <span className="w-7 h-7 rounded-full bg-red-800 border-2 border-amber-300/70 shadow flex items-center justify-center text-[10px] font-display font-bold text-amber-200">
                        SV
                      </span>
                    </div>
                    <div className="text-2xl font-display font-bold text-white">
                      {card.isInfiltrator ? 'Sei la Maschera Infiltrata!' : `Luogo: ${card.locationName}`}
                    </div>
                    <div className="text-sm text-amber-200">
                      Ruolo a Corte: <strong>{card.roleTitle}</strong>
                    </div>
                    <p className="text-xs text-stone-300 pt-1 leading-relaxed">
                      {card.isInfiltrator
                        ? 'Non conosci il luogo del ballo. Ascolta gli altri invitati, rispondi senza tradirti e cerca di dedurre dove vi trovate!'
                        : 'Poni domande sottili per smascherare chi non conosce questo palazzo, senza regalarne il nome all’infiltrato.'}
                    </p>
                  </div>
                );
              })()}

              <button
                onClick={() => {
                  tabletopSound.playCardFlip();
                  setIsPeekingLocal(false);
                  if (revealIndex + 1 < players.length) {
                    setRevealIndex(revealIndex + 1);
                  } else {
                    setPhase('DISCUSS');
                  }
                }}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-semibold text-xs cursor-pointer"
              >
                <EyeOff className="w-4 h-4" />
                <span>
                  {revealIndex + 1 < players.length
                    ? 'Richiudi Pergamena e Passa al Prossimo'
                    : 'Richiudi Pergamena e Apri il Ballo'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* PHASE 3: DISCUSSION & INTERROGATION */}
      {phase === 'DISCUSS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Online Phone Private Card Drawer */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl wood-walnut-frame p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-display font-semibold text-stone-100">
                  Clessidra del Consiglio
                </span>
                <span className="inline-flex items-center gap-1.5 text-lg font-mono-num font-bold text-amber-400">
                  <Clock className="w-4 h-4" />
                  {formatClock(secondsLeft)}
                </span>
              </div>

              {/* Online Private Secret Card Viewer */}
              {isOnline && onlineMyCard && (
                <div className="pt-3 border-t border-stone-800 space-y-3">
                  <button
                    onClick={() => {
                      tabletopSound.playCardFlip();
                      setIsPeekingOnline((v) => !v);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-stone-900 border border-amber-500/50 text-xs font-semibold text-amber-300 cursor-pointer"
                  >
                    {isPeekingOnline ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    <span>{isPeekingOnline ? 'Riponi la Mia Pergamena Segreta' : 'Apri la Mia Pergamena Segreta'}</span>
                  </button>
                  {isPeekingOnline && (
                    <div
                      className={`p-4 rounded-lg border-2 text-xs space-y-2 animate-card-reveal ${
                        onlineMyCard.isInfiltrator
                          ? 'bg-red-950/60 border-red-500/70 text-red-100'
                          : 'parchment-surface border-amber-400/70 text-amber-100'
                      }`}
                    >
                      <VenetianMaskEmblemSvg isInfiltrator={onlineMyCard.isInfiltrator} />
                      <div className="font-display font-bold text-base text-center">
                        {onlineMyCard.isInfiltrator
                          ? 'Sei la Maschera Infiltrata!'
                          : `Luogo: ${onlineMyCard.locationName}`}
                      </div>
                      <div className="text-center">
                        Ruolo: <strong>{onlineMyCard.roleTitle}</strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Suggested Question Card */}
              <div className="p-4 rounded-lg parchment-surface space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-400">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <HelpCircle className="w-3.5 h-3.5" />
                    Domanda del Salotto Veneziano
                  </span>
                  <button
                    onClick={() => setQuestionIdx((i) => (i + 1) % ICEBREAKER_QUESTIONS.length)}
                    className="underline text-stone-300 hover:text-amber-300 cursor-pointer"
                  >
                    Cambia domanda
                  </button>
                </div>
                <p className="text-sm text-stone-100 italic leading-relaxed">
                  &ldquo;{ICEBREAKER_QUESTIONS[questionIdx]}&rdquo;
                </p>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  onClick={() => {
                    tabletopSound.playBellChime();
                    setPhase('VOTE');
                    if (isOnline && isHost) {
                      void pushState('VOTE', locationName, infiltratorUid, {}, '', '');
                    }
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg brass-plaque font-bold text-xs transition-all cursor-pointer"
                >
                  <Vote className="w-4 h-4" />
                  <span>Convoca il Voto del Consiglio</span>
                </button>
                <button
                  onClick={() => setShowGuessLocationModal(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-red-950/60 hover:bg-red-900/75 border border-red-600/60 text-red-200 font-semibold text-xs transition-colors cursor-pointer"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Colpo di Scena Infiltrato: Svela il Luogo!</span>
                </button>
              </div>
            </div>
          </div>

          {/* All Possible Locations Reference Sheet */}
          <div className="lg:col-span-7 rounded-xl wood-walnut-frame p-5 space-y-4">
            <div>
              <h2 className="text-base font-display font-semibold text-stone-100">
                Atlante degli 8 Luoghi della Serenissima
              </h2>
              <p className="text-xs text-stone-400">
                Consultabile da tutti gli invitati durante l&apos;interrogatorio per calibrare indizi e bluff.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {VENETIAN_LOCATIONS.map((loc) => (
                <div
                  key={loc.name}
                  className="p-3.5 rounded-lg parchment-surface space-y-1"
                >
                  <div className="text-sm font-display font-bold text-amber-200">{loc.name}</div>
                  <div className="text-xs text-stone-300">{loc.hint}</div>
                </div>
              ))}
            </div>
          </div>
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
              {isOnline
                ? 'Chi accusi di essere la Maschera Infiltrata?'
                : `Voto di ${players[localVoterIdx]?.name}: chi è l'Infiltrato?`}
            </h2>
          </div>

          {isOnline && currentUid && votes[currentUid] ? (
            <div className="p-4 rounded-xl parchment-surface text-center space-y-3">
              <p className="text-sm text-stone-200">
                Il tuo sigillo di voto è nell&apos;urna. In attesa degli altri invitati ({Object.keys(votes).length}/{players.length})...
              </p>
              {isHost && (
                <button
                  onClick={() => void resolveVotes(votes)}
                  className="px-4 py-2 rounded-lg brass-plaque font-bold text-xs cursor-pointer"
                >
                  Apri l&apos;Urna e Proclama l&apos;Esito
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => void handleCastVote(p.id)}
                  className="flex items-center justify-between p-4 rounded-xl parchment-surface hover:border-amber-400 text-left transition-all cursor-pointer"
                >
                  <span className="font-semibold text-stone-100 text-sm">{p.name}</span>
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
