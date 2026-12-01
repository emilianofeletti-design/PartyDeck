import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  Users,
  Plus,
  Trash2,
  Share2,
  Check,
  Bot,
  User,
  Play,
  Code2,
  Dices,
  Sparkles,
  Wifi,
  LogIn,
  LogOut,
  DoorOpen,
  Copy,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  createOnlineRoom,
  joinOnlineRoom,
  leaveOnlineRoom,
  switchRoomGame,
  updateRoomGameState,
  dealPlayerSecret,
  recordOnlineMemberWin,
  subscribeToRoom,
  subscribeToMember,
  subscribeToMySecret,
  OnlineRoomDoc,
  OnlineMemberDoc,
  OnlineSecretDoc,
  RoomGameType,
} from './services/roomService';
import { ActiveView, TablePlayer, PlayerColor, GameCatalogItem } from './types/game';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GitHubDeployModal } from './components/GitHubDeployModal';
import { TombolaGame } from './components/TombolaGame';
import { RisicoGame } from './components/RisicoGame';
import { CodiceSegretoGame } from './components/CodiceSegretoGame';
import { MascheraVenezianaGame } from './components/MascheraVenezianaGame';
import { CarovanaTriviaGame } from './components/CarovanaTriviaGame';

const assetUrl = (relativePath: string) =>
  `${import.meta.env.BASE_URL}${relativePath.replace(/^\//, '')}`;

const HERO_IMAGE = assetUrl('src/assets/images/hero_tabletop_night_1796120670921.jpg');

const CATALOG_GAMES: GameCatalogItem[] = [
  {
    id: 'TOMBOLA',
    title: 'Tombola Napoletana 90',
    subtitle: 'Tabellone 6 Cartelle, Smorfia Napoletana e Significato dei Numeri',
    playersRange: '2–12 Giocatori',
    duration: '20 min',
    category: 'Tradizione Napoletana',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_dombola_board_1796120695251.jpg'),
    description:
      'La vera Tombola Napoletana con la Smorfia completa da 1 a 90 e il significato folkloristico di ogni numero. Estrai dal panariello in tempo reale sugli smartphone degli amici e conquista Ambo, Terna, Quaterna, Cinquina e Tombola.',
    rulesSummary: [
      'Smorfia Napoletana completa (dialetto, traduzione e significato)',
      'Libro della Smorfia ricercabile + Tabellone classico a 6 blocchi',
      'Cartelle personali sincronizzate dal vivo su ogni telefono',
    ],
  },
  {
    id: 'RISICO',
    title: 'Risico · Conquista Globale',
    subtitle: 'Mappa Tattica, Dadi 3 contro 2 e Obiettivi Segreti',
    playersRange: '2–6 Giocatori',
    duration: '35 min',
    category: 'Strategia & Dadi',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_risico_map_1796120695912.jpg'),
    description:
      'Schiera le tue armate corazzate su 16 territori strategici e 4 continenti. Lancia 3 dadi rossi contro 2 blu e consulta la tua Carta Obiettivo Segreto in privato direttamente sul tuo smartphone.',
    rulesSummary: [
      'Fasi ufficiali: Rinforzo, Attacco coi dadi e Manovra',
      'Obiettivi Segreti isolati sul telefono di ciascun comandante',
      'Giocabile online a distanza oppure in locale con Automa Deterministico (0 AI)',
    ],
  },
  {
    id: 'CODICE_SEGRETO',
    title: 'Codice Segreto · Agenti',
    subtitle: 'Griglia 5×5, Indizi dei Capispia e Sfida a Squadre',
    playersRange: '4–8 Giocatori',
    duration: '15 min',
    category: 'Parole & Deduzione',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_parola_segreta_1796120672016.jpg'),
    description:
      'Due squadre si sfidano su 25 carte parola in italiano. I Capispia sbloccano la vista colori segreta sul proprio telefono e trasmettono un indizio per trovare tutti gli agenti evitando l’Assassino.',
    rulesSummary: [
      'Griglia 5×5 sincronizzata in tempo reale tra tutti i telefoni',
      'Vista Capospia protetta da conferma privacy',
      'Registro indizi condiviso e punteggio automatico Rosso vs Blu',
    ],
  },
  {
    id: 'MASCHERA_VENEZIANA',
    title: 'Maschera Veneziana',
    subtitle: 'Luogo Segreto, Ruoli Veneziani e Caccia all’Infiltrato',
    playersRange: '3–8 Giocatori',
    duration: '15 min',
    category: 'Ruoli Segreti & Bluff',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_impostore_party_1796120673491.jpg'),
    description:
      'Ogni invitato riceve sul proprio telefono un celebre luogo veneziano e un ruolo, tranne l’Infiltrato Mascherato che deve bluffare senza farsi scoprire e provare a indovinare il luogo segreto.',
    rulesSummary: [
      'Ogni telefono legge solo la propria carta segreta (zero sbirciate)',
      'Domande rompi-ghiaccio, timer e votazione finale del consiglio',
      'Funziona sia a distanza sia nella stessa stanza',
    ],
  },
  {
    id: 'CAROVANA_TRIVIA',
    title: 'Carovana Trivia',
    subtitle: 'Corsa all’Oasi in 5 Materie con Clessidra 20s',
    playersRange: '2–8 Giocatori',
    duration: '20 min',
    category: 'Quiz & Cultura',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_sfida_cultura_1796120673199.jpg'),
    description:
      'Sfida il gruppo su Storia, Geografia, Scienze, Arte e Mitologia prima che la clessidra da 20 secondi si esaurisca. Ogni risposta corretta fa avanzare la tua carovana di 2 tappe verso l’Oasi d’Oro.',
    rulesSummary: [
      'Oltre 35 quesiti curati in italiano su 5 categorie',
      'Percorso della carovana animato e sincronizzato dal vivo',
      'Clessidra interattiva e Automa CPU deterministico per partite rapide',
    ],
  },
];

const PLAYER_COLORS: PlayerColor[] = ['red', 'blue', 'amber', 'emerald', 'purple', 'cyan'];

const COLOR_DOT_CLASSES: Record<PlayerColor, string> = {
  red: 'bg-red-500 text-red-100',
  blue: 'bg-blue-500 text-blue-100',
  amber: 'bg-amber-500 text-stone-950',
  emerald: 'bg-emerald-500 text-emerald-950',
  purple: 'bg-purple-500 text-purple-100',
  cyan: 'bg-cyan-500 text-cyan-950',
};

const DEFAULT_LOCAL_PLAYERS: TablePlayer[] = [
  { id: 'p1', name: 'Marco', isBot: false, color: 'red', wins: 1 },
  { id: 'p2', name: 'Giulia', isBot: false, color: 'amber', wins: 2 },
  { id: 'p3', name: 'Lorenzo', isBot: false, color: 'blue', wins: 0 },
  { id: 'p4', name: 'Automa CPU', isBot: true, color: 'emerald', wins: 0 },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('HOME');
  const [playMode, setPlayMode] = useState<'ONLINE' | 'LOCAL'>('ONLINE');

  // Firebase Auth state
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [nickname, setNickname] = useState<string>(() => {
    try {
      return localStorage.getItem('tavolo_sociale_nickname') || '';
    } catch {
      return '';
    }
  });

  // Online Room Firestore state
  const [joinCodeInput, setJoinCodeInput] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('stanza') || '').toUpperCase();
  });
  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('tavolo_active_room') || null;
    } catch {
      return null;
    }
  });
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomDoc | null>(null);
  const [onlineMembersMap, setOnlineMembersMap] = useState<Record<string, OnlineMemberDoc>>({});
  const [mySecret, setMySecret] = useState<OnlineSecretDoc | null>(null);
  const [roomError, setRoomError] = useState<string>('');
  const [roomBusy, setRoomBusy] = useState<boolean>(false);

  // Local group state (for offline/same-device play)
  const [localPlayers, setLocalPlayers] = useState<TablePlayer[]>(() => {
    try {
      const saved = localStorage.getItem('tavolo_sociale_players');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return parsed.map((p: TablePlayer) =>
            p.name === 'Comandante IA' ? { ...p, name: 'Automa CPU' } : p
          );
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_LOCAL_PLAYERS;
  });
  const [newPlayerName, setNewPlayerName] = useState<string>('');
  const [newPlayerIsBot, setNewPlayerIsBot] = useState<boolean>(false);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const [showGitHubModal, setShowGitHubModal] = useState<boolean>(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
      if (u && !nickname) {
        const defaultNick = (u.displayName || 'Giocatore').split(' ')[0].slice(0, 20);
        setNickname(defaultNick);
      }
    });
    return () => unsub();
  }, [nickname]);

  useEffect(() => {
    try {
      if (nickname) localStorage.setItem('tavolo_sociale_nickname', nickname);
    } catch {
      // Ignore
    }
  }, [nickname]);

  useEffect(() => {
    try {
      localStorage.setItem('tavolo_sociale_players', JSON.stringify(localPlayers));
    } catch {
      // Ignore
    }
  }, [localPlayers]);

  // Subscribe to Active Online Room in Firestore
  useEffect(() => {
    if (!authReady || !authUser || !activeRoomId) {
      setOnlineRoom(null);
      setOnlineMembersMap({});
      setMySecret(null);
      return;
    }

    const unsubRoom = subscribeToRoom(
      activeRoomId,
      (room) => {
        if (!room || room.status === 'closed' || !room.memberUids.includes(authUser.uid)) {
          setOnlineRoom(null);
          setActiveRoomId(null);
          sessionStorage.removeItem('tavolo_active_room');
          setActiveView('HOME');
          return;
        }
        setOnlineRoom(room);
        if (room.activeGame === 'LOBBY') {
          setActiveView('HOME');
        } else {
          setActiveView(room.activeGame as ActiveView);
        }
      },
      (err) => {
        setRoomError(err.message);
      }
    );

    const unsubSecret = subscribeToMySecret(activeRoomId, authUser.uid, (secret) => {
      setMySecret(secret);
    });

    return () => {
      unsubRoom();
      unsubSecret();
    };
  }, [authReady, authUser, activeRoomId]);

  // Subscribe individually to each member doc in room.memberUids (strictly <= 8, zero list queries)
  const memberUidKey = onlineRoom?.memberUids.join(',') || '';
  useEffect(() => {
    if (!authReady || !authUser || !activeRoomId || !onlineRoom) return;
    const unsubs = onlineRoom.memberUids.map((uid) =>
      subscribeToMember(activeRoomId, uid, (member) => {
        setOnlineMembersMap((prev) => {
          const next = { ...prev };
          if (member) next[uid] = member;
          else delete next[uid];
          return next;
        });
      })
    );
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, authUser, activeRoomId, memberUidKey, onlineRoom]);

  const onlinePlayersList: TablePlayer[] = useMemo(() => {
    if (!onlineRoom) return [];
    return onlineRoom.memberUids.map((uid, idx) => {
      const m = onlineMembersMap[uid];
      return {
        id: uid,
        name: m?.displayName || (uid === onlineRoom.hostUid ? onlineRoom.hostName : `Giocatore ${idx + 1}`),
        isBot: false,
        color: m?.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
        wins: m?.wins ?? 0,
      };
    });
  }, [onlineRoom, onlineMembersMap]);

  const isInOnlineRoom = Boolean(onlineRoom && authUser);
  const isOnlineHost = Boolean(isInOnlineRoom && onlineRoom?.hostUid === authUser?.uid);
  const activePlayers = isInOnlineRoom ? onlinePlayersList : localPlayers;

  const handleGoogleSignIn = async () => {
    setRoomError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Accesso Google annullato.');
    }
  };

  const handleCreateRoom = async () => {
    if (!authUser) {
      await handleGoogleSignIn();
      return;
    }
    setRoomError('');
    setRoomBusy(true);
    try {
      const displayName = nickname.trim() || authUser.displayName || 'Organizzatore';
      const newCode = await createOnlineRoom(authUser.uid, displayName);
      setActiveRoomId(newCode);
      sessionStorage.setItem('tavolo_active_room', newCode);
      setPlayMode('ONLINE');
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Impossibile creare la stanza.');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      await handleGoogleSignIn();
      return;
    }
    if (!joinCodeInput.trim()) return;
    setRoomError('');
    setRoomBusy(true);
    try {
      const displayName = nickname.trim() || authUser.displayName || 'Giocatore';
      const { roomId } = await joinOnlineRoom(joinCodeInput, authUser.uid, displayName);
      setActiveRoomId(roomId);
      sessionStorage.setItem('tavolo_active_room', roomId);
      setPlayMode('ONLINE');
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Errore durante l’accesso alla stanza.');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!onlineRoom || !authUser) return;
    setRoomBusy(true);
    try {
      await leaveOnlineRoom(onlineRoom.roomId, authUser.uid, isOnlineHost);
      setActiveRoomId(null);
      setOnlineRoom(null);
      sessionStorage.removeItem('tavolo_active_room');
      setActiveView('HOME');
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Errore uscita stanza.');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleLaunchGame = async (gameId: ActiveView) => {
    if (gameId === 'HOME') {
      if (isInOnlineRoom && isOnlineHost && onlineRoom) {
        await switchRoomGame(onlineRoom.roomId, 'LOBBY', {});
      }
      setActiveView('HOME');
      return;
    }

    if (isInOnlineRoom && onlineRoom) {
      if (!isOnlineHost) {
        setRoomError(`Solo l’organizzatore (${onlineRoom.hostName}) può avviare un nuovo gioco per tutti i telefoni nella stanza.`);
        return;
      }
      await switchRoomGame(onlineRoom.roomId, gameId as RoomGameType, {});
      setActiveView(gameId);
    } else {
      setActiveView(gameId);
    }
  };

  const handleRecordWin = (playerId: string) => {
    if (isInOnlineRoom && onlineRoom) {
      const currentWins = onlineMembersMap[playerId]?.wins ?? 0;
      void recordOnlineMemberWin(onlineRoom.roomId, playerId, currentWins);
    } else {
      setLocalPlayers((prev) =>
        prev.map((p) => (p.id === playerId ? { ...p, wins: p.wins + 1 } : p))
      );
    }
  };

  const handleCopyInviteLink = () => {
    const code = onlineRoom?.roomId || joinCodeInput || 'TAVOLO';
    const url = `${window.location.origin}${window.location.pathname}?stanza=${encodeURIComponent(code)}`;
    navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  const handleAddLocalPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed || localPlayers.length >= 8) return;
    const used = new Set(localPlayers.map((p) => p.color));
    const nextColor =
      PLAYER_COLORS.find((c) => !used.has(c)) ||
      PLAYER_COLORS[localPlayers.length % PLAYER_COLORS.length];
    setLocalPlayers((prev) => [
      ...prev,
      { id: `p-${Date.now()}`, name: trimmed, isBot: newPlayerIsBot, color: nextColor, wins: 0 },
    ]);
    setNewPlayerName('');
    setNewPlayerIsBot(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#121a16] text-[#f4f1ea]">
      {/* Top Bar Contract: Strictly 1 row, 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-[#121a16]/95 backdrop-blur border-b border-stone-800/90">
        <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Brand Title */}
          <button
            onClick={() => void handleLaunchGame('HOME')}
            className="text-lg sm:text-xl font-display font-bold tracking-tight text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tavolo Sociale
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-300">
            <button
              onClick={() => void handleLaunchGame('HOME')}
              className={`hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'HOME' ? 'text-amber-300 underline' : ''
              }`}
            >
              Salotto
            </button>
            <button
              onClick={() => void handleLaunchGame('TOMBOLA')}
              className={`hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'TOMBOLA' ? 'text-amber-300 underline' : ''
              }`}
            >
              Tombola
            </button>
            <button
              onClick={() => void handleLaunchGame('RISICO')}
              className={`hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'RISICO' ? 'text-amber-300 underline' : ''
              }`}
            >
              Risico
            </button>
            <a
              href="#stanza-multiplayer"
              onClick={() => setActiveView('HOME')}
              className="hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isInOnlineRoom ? `Stanza ${onlineRoom?.roomId}` : 'Stanze Live'}
            </a>
            <button
              onClick={() => setShowGitHubModal(true)}
              className="hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              GitHub Pages
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Active Online Room Compact Banner (when connected across phones) */}
      {isInOnlineRoom && onlineRoom && (
        <div className="bg-emerald-950/50 border-b border-emerald-700/40 px-4 sm:px-6 py-2">
          <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-emerald-100">
              <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Stanza Online <strong className="font-mono-num text-amber-300">{onlineRoom.roomId}</strong>
                {' · '}
                {onlinePlayersList.length} telefoni collegati ({onlinePlayersList.map((p) => p.name).join(', ')})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleCopyInviteLink}
                className="flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 font-medium cursor-pointer"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedInvite ? 'Link Copiato!' : 'Copia Link Invito'}</span>
              </button>
              <button
                onClick={() => void handleLeaveRoom()}
                className="px-3 py-1 rounded bg-stone-900/80 hover:bg-red-950/70 text-stone-300 hover:text-red-200 cursor-pointer"
              >
                {isOnlineHost ? 'Chiudi Stanza' : 'Esci'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1">
        {activeView === 'TOMBOLA' && (
          <TombolaGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            onPushGameState={
              onlineRoom
                ? (state) => updateRoomGameState(onlineRoom.roomId, state)
                : undefined
            }
          />
        )}

        {activeView === 'RISICO' && (
          <RisicoGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            mySecret={mySecret}
            onPushGameState={
              onlineRoom
                ? (state) => updateRoomGameState(onlineRoom.roomId, state)
                : undefined
            }
            onDealSecret={
              onlineRoom
                ? (uid, payload) => dealPlayerSecret(onlineRoom.roomId, uid, 'RISICO', payload)
                : undefined
            }
          />
        )}

        {activeView === 'CODICE_SEGRETO' && (
          <CodiceSegretoGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            onPushGameState={
              onlineRoom
                ? (state) => updateRoomGameState(onlineRoom.roomId, state)
                : undefined
            }
          />
        )}

        {activeView === 'MASCHERA_VENEZIANA' && (
          <MascheraVenezianaGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            mySecret={mySecret}
            onPushGameState={
              onlineRoom
                ? (state) => updateRoomGameState(onlineRoom.roomId, state)
                : undefined
            }
            onDealSecret={
              onlineRoom
                ? (uid, payload) =>
                    dealPlayerSecret(onlineRoom.roomId, uid, 'MASCHERA_VENEZIANA', payload)
                : undefined
            }
          />
        )}

        {activeView === 'CAROVANA_TRIVIA' && (
          <CarovanaTriviaGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            onPushGameState={
              onlineRoom
                ? (state) => updateRoomGameState(onlineRoom.roomId, state)
                : undefined
            }
          />
        )}

        {activeView === 'HOME' && (
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-14">
            {/* Section 1: Hero Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-7 rounded-2xl wood-walnut-frame p-2">
                <div className="h-full flex flex-col justify-between rounded-xl bg-baize-felt baize-stitched p-6 sm:p-8 space-y-6">
                  <div className="space-y-4">
                    <div className="text-xs text-amber-300 font-medium tracking-wide">
                      PWA Multiplayer Multi-Telefono &middot; Online a Distanza o Stessa Stanza &middot; GitHub Pages Safe
                    </div>
                    <h1
                      className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold text-stone-100 leading-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      Ognuno dal proprio telefono, insieme allo stesso tavolo.
                    </h1>
                    <p className="text-sm sm:text-base text-stone-200/95 leading-relaxed max-w-2xl">
                      Crea una stanza in tempo reale e invita amici in paesi lontani o seduti sul divano accanto a te. Tutti e 5 i giochi di società — dalla <strong>Tombola Napoletana con Smorfia e significati</strong> a <strong>Risico</strong>, <strong>Codice Segreto</strong>, <strong>Maschera Veneziana</strong> e <strong>Carovana Trivia</strong> — sono pronti da giocare subito.
                    </p>
                  </div>

                  <div className="space-y-4 pt-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => void handleLaunchGame('TOMBOLA')}
                        className="flex items-center gap-2 px-5 py-3 rounded-lg brass-plaque hover:brightness-110 font-bold text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Tombola Napoletana</span>
                      </button>
                    <button
                      onClick={() => void handleLaunchGame('RISICO')}
                      className="flex items-center gap-2 px-5 py-3 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-100 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Dices className="w-4 h-4 text-amber-400" />
                      <span>Gioca a Risico</span>
                    </button>
                    <a
                      href="#stanza-multiplayer"
                      className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#121a16] hover:bg-stone-900 border border-emerald-700/50 text-emerald-300 font-medium text-xs transition-colors whitespace-nowrap shrink-0"
                    >
                      <Wifi className="w-4 h-4" />
                      <span>Crea / Entra in Stanza Online</span>
                    </a>
                  </div>

                  <div className="text-xs text-stone-300 pt-2 border-t border-emerald-900/60">
                    <span>5 Giochi Completi Disponibili</span>
                    <span className="mx-2" aria-hidden="true">&middot;</span>
                    <span>Sync Firebase Real-Time</span>
                    <span className="mx-2" aria-hidden="true">&middot;</span>
                    <span>Motori Deterministici Locali (0 AI)</span>
                  </div>
                </div>
                </div>
              </div>

              {/* Hero Media Card */}
              <div className="lg:col-span-5 rounded-2xl overflow-hidden wood-walnut-frame relative min-h-[280px] flex flex-col justify-end">
                {!brokenImages['hero'] ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Tavolo da gioco in legno di noce con pedine, dadi in ottone e carte"
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImages((prev) => ({ ...prev, hero: true }))}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#1f2e25] to-[#121a16] flex items-center justify-center">
                    <Dices className="w-16 h-16 text-amber-500/40" />
                  </div>
                )}
                <div className="relative z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-6 space-y-1.5">
                  <div className="text-xs text-amber-300 font-mono-num">
                    {isInOnlineRoom
                      ? `STANZA ONLINE ATTIVA · ${onlineRoom?.roomId}`
                      : 'MODALITÀ LOCALE O STANZA ONLINE LIVE'}
                  </div>
                  <div className="text-lg font-display font-bold text-white">
                    Al tavolo ora: {activePlayers.map((p) => p.name).join(', ')}
                  </div>
                  <p className="text-xs text-stone-300">
                    Scegli un gioco dal catalogo qui sotto oppure apri una stanza online per collegare i telefoni degli amici.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 2: Stanza Multiplayer Multi-Telefono (Online Live + Locale) */}
            <section
              id="stanza-multiplayer"
              className="rounded-2xl wood-walnut-frame p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-800 pb-5">
                <div className="space-y-1">
                  <div className="text-xs text-amber-400 font-medium">
                    MODALITÀ DI CONNESIONE DEL GRUPPO
                  </div>
                  <h2 className="text-2xl font-display font-bold text-stone-100">
                    Gioca Ognuno dal Proprio Telefono o sullo Stesso Dispositivo
                  </h2>
                </div>

                {/* Segmented Switcher: Online vs Local */}
                <div className="flex items-center gap-1 p-1 bg-stone-900 rounded-lg border border-stone-800">
                  <button
                    onClick={() => setPlayMode('ONLINE')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      playMode === 'ONLINE'
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    <span>Stanza Online (Più Telefoni)</span>
                  </button>
                  <button
                    onClick={() => setPlayMode('LOCAL')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      playMode === 'LOCAL'
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Tavolo Locale / Offline</span>
                  </button>
                </div>
              </div>

              {roomError && (
                <div className="p-3.5 rounded-lg bg-red-950/45 border border-red-600/50 text-xs text-red-200">
                  {roomError}
                </div>
              )}

              {playMode === 'ONLINE' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Auth & Create/Join Room */}
                  <div className="lg:col-span-5 rounded-xl bg-[#121a16] border border-stone-800 p-5 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-stone-800">
                      <div className="text-sm font-display font-semibold text-stone-100">
                        {authUser ? `Profilo: ${authUser.displayName || 'Connesso'}` : 'Accedi per le Stanze Online'}
                      </div>
                      {authUser ? (
                        <button
                          onClick={() => void signOut(auth)}
                          className="flex items-center gap-1 text-xs text-stone-400 hover:text-red-300 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Esci</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => void handleGoogleSignIn()}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Accedi con Google</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="online-nickname" className="block text-xs text-stone-400">
                        Il tuo nome visibile al tavolo (max 30 caratteri)
                      </label>
                      <input
                        id="online-nickname"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        maxLength={30}
                        placeholder="Es. Emiliano..."
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#17221c] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {!isInOnlineRoom ? (
                      <div className="space-y-4 pt-1">
                        <button
                          disabled={roomBusy}
                          onClick={() => void handleCreateRoom()}
                          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{authUser ? 'Crea Nuova Stanza Online' : 'Accedi con Google e Crea Stanza'}</span>
                        </button>

                        <form onSubmit={(e) => void handleJoinRoom(e)} className="pt-3 border-t border-stone-800 space-y-2.5">
                          <label htmlFor="join-room-code" className="block text-xs text-stone-400">
                            Hai già un codice stanza ricevuto da un amico?
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="join-room-code"
                              type="text"
                              value={joinCodeInput}
                              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                              placeholder="TAVOLO-4821"
                              maxLength={32}
                              className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#17221c] border border-stone-700 font-mono-num text-sm text-amber-300 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="submit"
                              disabled={roomBusy || !joinCodeInput.trim()}
                              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <DoorOpen className="w-4 h-4" />
                              <span>Entra</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    ) : (
                      <div className="p-4 rounded-lg bg-emerald-950/35 border border-emerald-700/50 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-emerald-300">Codice Stanza da condividere:</span>
                          <span className="text-base font-mono-num font-bold text-amber-300">
                            {onlineRoom?.roomId}
                          </span>
                        </div>
                        <button
                          onClick={handleCopyInviteLink}
                          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer"
                        >
                          {copiedInvite ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                          <span>{copiedInvite ? 'Link di Invito Copiato!' : 'Invia Link agli Amici (WhatsApp / Telegram)'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Right: Connected Phones Roster */}
                  <div className="lg:col-span-7 rounded-xl bg-[#121a16] border border-stone-800 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-display font-semibold text-stone-100">
                        {isInOnlineRoom
                          ? `Giocatori Collegati nella Stanza (${onlinePlayersList.length}/8)`
                          : 'Come funziona il Multiplayer Multi-Telefono'}
                      </h3>
                      {isInOnlineRoom && (
                        <span className="text-xs font-mono-num text-emerald-400">
                          Sincronizzato in tempo reale
                        </span>
                      )}
                    </div>

                    {isInOnlineRoom ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {onlinePlayersList.map((player, idx) => (
                          <div
                            key={player.id}
                            className="flex items-center justify-between p-3.5 rounded-lg bg-[#17221c] border border-stone-800"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num font-bold text-xs shrink-0 ${
                                  COLOR_DOT_CLASSES[player.color]
                                }`}
                              >
                                0{idx + 1}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-stone-100 truncate">
                                  {player.name} {player.id === authUser?.uid ? '(Tu)' : ''}
                                </div>
                                <div className="text-xs text-stone-400 font-mono-num">
                                  {player.id === onlineRoom?.hostUid ? 'Organizzatore' : 'Ospite'} &middot; {player.wins} Vittorie
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-stone-300">
                        <div className="p-3.5 rounded-lg bg-[#17221c] border border-stone-800 space-y-1">
                          <div className="font-mono-num text-amber-400">01. Crea la Stanza</div>
                          <p className="leading-relaxed">
                            Un giocatore accede con Google e genera un codice unico (es. <code className="text-amber-200">TAVOLO-4821</code>).
                          </p>
                        </div>
                        <div className="p-3.5 rounded-lg bg-[#17221c] border border-stone-800 space-y-1">
                          <div className="font-mono-num text-amber-400">02. Ognuno dal Telefono</div>
                          <p className="leading-relaxed">
                            Gli amici (in casa o all&apos;estero) aprono il link dal proprio smartphone ed entrano nella stessa stanza.
                          </p>
                        </div>
                        <div className="p-3.5 rounded-lg bg-[#17221c] border border-stone-800 space-y-1">
                          <div className="font-mono-num text-amber-400">03. Carte Segrete Private</div>
                          <p className="leading-relaxed">
                            Le cartelle della Tombola, gli obiettivi di Risico e le maschere restano visibili solo sul telefono di chi gioca.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* LOCAL GROUP MANAGEMENT */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <form
                    onSubmit={handleAddLocalPlayer}
                    className="lg:col-span-4 rounded-xl bg-[#121a16] border border-stone-800 p-5 space-y-4"
                  >
                    <h3 className="text-base font-display font-semibold text-stone-100">
                      Aggiungi Giocatore Locale
                    </h3>
                    <input
                      type="text"
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      placeholder="Nome del giocatore..."
                      maxLength={20}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#17221c] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-stone-300">Tipo:</span>
                      <div className="flex items-center gap-1 p-1 bg-[#17221c] rounded-lg border border-stone-800">
                        <button
                          type="button"
                          onClick={() => setNewPlayerIsBot(false)}
                          className={`px-2.5 py-1 text-xs rounded cursor-pointer ${
                            !newPlayerIsBot ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400'
                          }`}
                        >
                          Umano
                        </button>
                        <button
                          type="button"
                          onClick={() => setNewPlayerIsBot(true)}
                          className={`px-2.5 py-1 text-xs rounded cursor-pointer ${
                            newPlayerIsBot ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400'
                          }`}
                        >
                          Automa CPU
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={!newPlayerName.trim() || localPlayers.length >= 8}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-semibold text-xs cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Aggiungi al Tavolo</span>
                    </button>
                  </form>

                  <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {localPlayers.map((player, index) => (
                      <div
                        key={player.id}
                        className="flex items-center justify-between p-4 rounded-xl bg-[#121a16] border border-stone-800"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono-num font-bold text-xs shrink-0 ${
                              COLOR_DOT_CLASSES[player.color]
                            }`}
                          >
                            0{index + 1}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-stone-100 truncate">
                              {player.name}
                            </div>
                            <div className="text-xs text-stone-400 font-mono-num">
                              {player.isBot ? 'Automa CPU (Deterministico)' : 'Umano'} &middot; {player.wins} Vittorie
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setLocalPlayers((prev) =>
                                prev.map((p) => (p.id === player.id ? { ...p, isBot: !p.isBot } : p))
                              )
                            }
                            className="p-2 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                            title="Cambia Umano / Automa CPU"
                          >
                            {player.isBot ? (
                              <Bot className="w-4 h-4 text-amber-400" />
                            ) : (
                              <User className="w-4 h-4 text-stone-300" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={localPlayers.length <= 2}
                            onClick={() =>
                              setLocalPlayers((prev) => prev.filter((p) => p.id !== player.id))
                            }
                            className="p-2 rounded-lg bg-stone-900 hover:bg-red-950/60 border border-stone-800 text-stone-400 hover:text-red-300 disabled:opacity-30 cursor-pointer"
                            title="Rimuovi giocatore"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Section 3: Catalogo Completo dei 5 Giochi di Società */}
            <section id="catalogo-giochi" className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-800 pb-4">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-display font-bold text-stone-100">
                    Tutti i Giochi di Società (5 Pronti al Tavolo)
                  </h2>
                  <p className="text-sm text-stone-400 mt-1">
                    {isInOnlineRoom
                      ? `In stanza online (${onlineRoom?.roomId}): l'organizzatore sceglie il gioco e tutti i telefoni si aprono insieme.`
                      : 'Scegli un gioco per iniziare subito in locale oppure crea una stanza online qui sopra.'}
                  </p>
                </div>
                <button
                  onClick={() => setShowGitHubModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-stone-900 border border-stone-800 hover:border-amber-500/50 text-xs font-medium text-amber-300 transition-colors cursor-pointer"
                >
                  <Code2 className="w-4 h-4" />
                  <span>Distribuzione GitHub Pages Multi-PWA</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {CATALOG_GAMES.map((game) => (
                  <article
                    key={game.id}
                    className="rounded-xl wood-walnut-frame hover:border-amber-400 transition-all overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="aspect-[4/3] w-full bg-[#101814] relative overflow-hidden border-b border-stone-800">
                        {!brokenImages[game.id] ? (
                          <img
                            src={game.imagePath}
                            alt={game.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-stone-900 to-stone-950">
                            <Sparkles className="w-10 h-10 text-amber-500/40" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#17221c] via-transparent to-transparent" />
                      </div>

                      <div className="p-5 space-y-3">
                        <div className="text-xs text-amber-400 font-medium">
                          <span>{game.category}</span>
                          <span className="mx-1.5" aria-hidden="true">&middot;</span>
                          <span>{game.playersRange}</span>
                          <span className="mx-1.5" aria-hidden="true">&middot;</span>
                          <span>{game.duration}</span>
                        </div>

                        <div>
                          <h3 className="text-xl font-display font-bold text-stone-100">
                            {game.title}
                          </h3>
                          <p className="text-xs text-stone-400 mt-0.5">{game.subtitle}</p>
                        </div>

                        <p className="text-sm text-stone-300 leading-relaxed">
                          {game.description}
                        </p>

                        <ul className="space-y-1.5 pt-2 border-t border-stone-800/80 text-xs text-stone-300">
                          {game.rulesSummary.map((rule, rIdx) => (
                            <li key={rIdx} className="flex items-start gap-2">
                              <span className="text-amber-400 font-mono-num">0{rIdx + 1}.</span>
                              <span>{rule}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="p-5 pt-0">
                      <button
                        onClick={() => void handleLaunchGame(game.id)}
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg brass-plaque hover:brightness-110 font-bold text-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {isInOnlineRoom
                            ? `Avvia per la Stanza (${onlinePlayersList.length})`
                            : `Gioca a ${game.title.split(' ·')[0]}`}
                        </span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-stone-800/80 py-6 px-4 sm:px-6 mt-12">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-stone-400">
          <div>
            Tavolo Sociale PWA &middot; Multiplayer Multi-Telefono &amp; Manifest Isolato GitHub Pages
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button onClick={() => void handleLaunchGame('TOMBOLA')} className="hover:text-amber-300 cursor-pointer">
              Tombola Napoletana
            </button>
            <button onClick={() => void handleLaunchGame('RISICO')} className="hover:text-amber-300 cursor-pointer">
              Risico
            </button>
            <button onClick={() => void handleLaunchGame('CODICE_SEGRETO')} className="hover:text-amber-300 cursor-pointer">
              Codice Segreto
            </button>
            <button onClick={() => void handleLaunchGame('MASCHERA_VENEZIANA')} className="hover:text-amber-300 cursor-pointer">
              Maschera Veneziana
            </button>
            <button onClick={() => void handleLaunchGame('CAROVANA_TRIVIA')} className="hover:text-amber-300 cursor-pointer">
              Carovana Trivia
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />
      <GitHubDeployModal isOpen={showGitHubModal} onClose={() => setShowGitHubModal(false)} />
    </div>
  );
}
