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
  Dices,
  Sparkles,
  Wifi,
  LogIn,
  LogOut,
  DoorOpen,
  Copy,
  SlidersHorizontal,
  BookOpen,
  X,
  QrCode,
  Trophy,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  createOnlineRoom,
  joinOnlineRoom,
  leaveOnlineRoom,
  switchRoomGame,
  updateRoomGameState,
  mutateRoomGameState,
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
import { MobileCollapsible } from './components/MobileCollapsible';
import { RoomQrModal } from './components/RoomQrModal';
import { TableQuickReactions, TableReactionPayload } from './components/TableQuickReactions';
import {
  TournamentModal,
  TournamentTopBanner,
  TournamentState,
  TournamentGameId,
} from './components/TournamentModal';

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
      'Estrazione dal panariello con i 90 numeri della Smorfia Napoletana, significato tradizionale e verifica di Ambo, Terna, Quaterna, Cinquina e Tombola.',
    rulesSummary: [
      'Smorfia Napoletana completa (dialetto, traduzione e significato)',
      'Libro della Smorfia ricercabile + Tabellone classico a 6 blocchi',
      'Cartelle personali dedicate per ogni partecipante',
    ],
  },
  {
    id: 'RISICO',
    title: 'WarWorld · Conquista Mondiale',
    subtitle: '42 Territori, 6 Continenti, Dadi 3 contro 3, Mazzo 44 Carte e 14 Obiettivi',
    playersRange: '2–6 Giocatori',
    duration: '40 min',
    category: 'Strategia & Dadi',
    status: 'DISPONIBILE',
    imagePath: assetUrl('src/assets/images/game_risico_map_1796120695912.jpg'),
    description:
      'Strategia su mappa a 42 territori e 6 continenti con combattimenti 3 dadi contro 3, mazzo da 44 carte per i Tris di rinforzo e 14 obiettivi segreti.',
    rulesSummary: [
      '42 territori ufficiali, 6 continenti e mappa cartografica su pergamena',
      'Lancio dadi 3 vs 3, mazzo 44 carte territorio (Tris) e 14 obiettivi segreti',
      'Obiettivo personale riservato + avversari CPU in modalità locale',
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
      'Due squadre si sfidano su una griglia di 25 parole: i Capispia trasmettono indizi mirati per contattare i propri agenti evitando l’Assassino.',
    rulesSummary: [
      'Griglia 5×5 condivisa tra Squadra Rossa e Squadra Blu',
      'Mappa colori riservata ai soli Capispia',
      'Registro indizi e punteggio automatico di squadra',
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
      'Indagine sociale tra i palazzi di Venezia: scopri chi tra gli invitati è l’Infiltrato Mascherato che ignora il luogo segreto dell’incontro.',
    rulesSummary: [
      'Carta ruolo e luogo segreto visibili solo al titolare',
      'Domande rompi-ghiaccio, timer e votazione del consiglio',
      'Riscatto finale dell’Infiltrato sul luogo segreto',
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
      'Sfida su Storia, Geografia, Scienze, Arte e Mitologia con clessidra da 20 secondi per far avanzare la propria carovana fino all’Oasi d’Oro.',
    rulesSummary: [
      'Quesiti curati in italiano su 5 materie',
      'Tracciato della carovana verso il traguardo a 10 tappe',
      'Clessidra da 20 secondi e avversari CPU per partite rapide',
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
  { id: 'p1', name: 'Giocatore', isBot: false, color: 'red', wins: 0 },
  { id: 'p2', name: 'CPU 1', isBot: true, color: 'amber', wins: 0 },
  { id: 'p3', name: 'CPU 2', isBot: true, color: 'blue', wins: 0 },
  { id: 'p4', name: 'CPU 3', isBot: true, color: 'emerald', wins: 0 },
];

// Regola rigorosa: 1 solo giocatore umano per telefono (seat 0); gli altri posti in locale sono sempre CPU
function normalizeSinglePhonePlayers(list: TablePlayer[]): TablePlayer[] {
  let humanAssigned = false;
  return list.map((p, idx) => {
    const isLegacyMockHuman = p.name === 'Marco';
    const cleanName = isLegacyMockHuman
      ? 'Giocatore'
      : p.name === 'Comandante IA'
      ? 'CPU'
      : p.name.replace(/^Generale CPU\s*/i, 'CPU ').replace(/^Automa CPU\s*/i, 'CPU ');
    const cleanWins = isLegacyMockHuman && p.wins === 1 ? 0 : p.wins;

    if (!humanAssigned && (!p.isBot || idx === 0)) {
      humanAssigned = true;
      return { ...p, name: cleanName, wins: cleanWins, isBot: false };
    }
    return {
      ...p,
      name: cleanName,
      wins: cleanWins,
      isBot: true,
    };
  });
}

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

  // Local group state (strictly 1 human player for this phone + CPU opponents)
  const [localPlayers, setLocalPlayers] = useState<TablePlayer[]>(() => {
    try {
      const saved = localStorage.getItem('tavolo_sociale_players');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return normalizeSinglePhonePlayers(parsed);
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_LOCAL_PLAYERS;
  });
  const [newPlayerName, setNewPlayerName] = useState<string>('');
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const [showGitHubModal, setShowGitHubModal] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showTournamentModal, setShowTournamentModal] = useState<boolean>(false);
  const [localTournament, setLocalTournament] = useState<TournamentState | null>(() => {
    try {
      const saved = localStorage.getItem('tavolo_sociale_tournament');
      return saved ? (JSON.parse(saved) as TournamentState) : null;
    } catch {
      return null;
    }
  });
  const [selectedRulesGame, setSelectedRulesGame] = useState<GameCatalogItem | null>(null);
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

  useEffect(() => {
    try {
      if (localTournament) {
        localStorage.setItem('tavolo_sociale_tournament', JSON.stringify(localTournament));
      } else {
        localStorage.removeItem('tavolo_sociale_tournament');
      }
    } catch {
      // Ignore
    }
  }, [localTournament]);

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

  const activeTournament: TournamentState | null = useMemo(() => {
    if (isInOnlineRoom && onlineRoom) {
      const remoteT = onlineRoom.gameState?.tournamentState as TournamentState | undefined;
      return remoteT && remoteT.active ? remoteT : null;
    }
    return localTournament && localTournament.active ? localTournament : null;
  }, [isInOnlineRoom, onlineRoom, localTournament]);

  const remoteReaction: TableReactionPayload | null = useMemo(() => {
    if (isInOnlineRoom && onlineRoom?.gameState?.tableReaction) {
      return onlineRoom.gameState.tableReaction as TableReactionPayload;
    }
    return null;
  }, [isInOnlineRoom, onlineRoom?.gameState?.tableReaction]);

  const getPreservedRoomMeta = (sourceState?: Record<string, unknown>) => {
    const base = sourceState || onlineRoom?.gameState || {};
    const meta: Record<string, unknown> = {};
    if (base.tableReaction !== undefined) {
      meta.tableReaction = base.tableReaction;
    }
    if (base.tournamentState !== undefined) {
      meta.tournamentState = base.tournamentState;
    }
    return meta;
  };

  const handlePushOnlineGameState = async (state: Record<string, unknown>) => {
    if (!onlineRoom) return;
    await updateRoomGameState(onlineRoom.roomId, {
      ...getPreservedRoomMeta(),
      ...state,
    });
  };

  const handleMutateOnlineGameState = async (
    mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
  ): Promise<Record<string, unknown> | null> => {
    if (!onlineRoom) return null;
    return await mutateRoomGameState(onlineRoom.roomId, (current) => {
      const next = mutator(current);
      if (!next) return null;
      return {
        ...getPreservedRoomMeta(current),
        ...next,
      };
    });
  };

  const syncTournamentState = async (nextTournament: TournamentState | null) => {
    if (isInOnlineRoom && onlineRoom) {
      await mutateRoomGameState(onlineRoom.roomId, (current) => ({
        ...current,
        tournamentState: nextTournament,
      }));
    } else {
      setLocalTournament(nextTournament);
    }
  };

  const handleSendOnlineReaction = async (payload: TableReactionPayload) => {
    if (isInOnlineRoom && onlineRoom) {
      await mutateRoomGameState(onlineRoom.roomId, (current) => ({
        ...current,
        tableReaction: payload,
      }));
    }
  };

  const handleLaunchGame = async (gameId: ActiveView) => {
    if (gameId === 'HOME') {
      if (isInOnlineRoom && isOnlineHost && onlineRoom) {
        await switchRoomGame(onlineRoom.roomId, 'LOBBY', getPreservedRoomMeta());
      }
      setActiveView('HOME');
      return;
    }

    if (isInOnlineRoom && onlineRoom) {
      if (!isOnlineHost) {
        setRoomError(`Solo l’organizzatore (${onlineRoom.hostName}) può avviare un nuovo gioco per tutti i telefoni nella stanza.`);
        return;
      }
      await switchRoomGame(onlineRoom.roomId, gameId as RoomGameType, getPreservedRoomMeta());
      setActiveView(gameId);
    } else {
      setActiveView(gameId);
    }
  };

  const handleStartTournament = async (title: string, stages: TournamentGameId[]) => {
    const initialPoints: Record<string, number> = {};
    activePlayers.forEach((p) => {
      initialPoints[p.id] = 0;
    });
    const newTournament: TournamentState = {
      active: true,
      title,
      stages,
      currentStageIndex: 0,
      pointsByPlayer: initialPoints,
      stageWinners: stages.map(() => null),
      completed: false,
    };

    if (isInOnlineRoom && onlineRoom) {
      if (!isOnlineHost) return;
      await switchRoomGame(onlineRoom.roomId, stages[0] as RoomGameType, {
        ...getPreservedRoomMeta(),
        tournamentState: newTournament,
      });
      setActiveView(stages[0]);
    } else {
      setLocalTournament(newTournament);
      setActiveView(stages[0]);
    }
  };

  const handleLaunchTournamentStage = async (stageIndex: number) => {
    if (!activeTournament) return;
    const clampedIdx = Math.max(0, Math.min(activeTournament.stages.length - 1, stageIndex));
    const targetGame = activeTournament.stages[clampedIdx];
    const updatedTournament: TournamentState = {
      ...activeTournament,
      currentStageIndex: clampedIdx,
    };

    if (isInOnlineRoom && onlineRoom) {
      if (!isOnlineHost) return;
      await switchRoomGame(onlineRoom.roomId, targetGame as RoomGameType, {
        ...getPreservedRoomMeta(),
        tournamentState: updatedTournament,
      });
      setActiveView(targetGame);
    } else {
      setLocalTournament(updatedTournament);
      setActiveView(targetGame);
    }
  };

  const handleNextTournamentStage = async () => {
    if (!activeTournament) return;
    const nextIdx = activeTournament.currentStageIndex + 1;
    if (nextIdx >= activeTournament.stages.length) {
      const completedState: TournamentState = {
        ...activeTournament,
        completed: true,
      };
      await syncTournamentState(completedState);
      return;
    }
    await handleLaunchTournamentStage(nextIdx);
  };

  const handleEndTournament = async () => {
    await syncTournamentState(null);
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

    if (activeTournament && activeTournament.active && !activeTournament.completed) {
      const stageIdx = activeTournament.currentStageIndex;
      if (!activeTournament.stageWinners[stageIdx]) {
        const nextPoints = { ...activeTournament.pointsByPlayer };
        activePlayers.forEach((p) => {
          const prevPts = nextPoints[p.id] ?? 0;
          nextPoints[p.id] = prevPts + (p.id === playerId ? 3 : 1);
        });
        const nextStageWinners = [...activeTournament.stageWinners];
        nextStageWinners[stageIdx] = playerId;
        const isLastStage = stageIdx >= activeTournament.stages.length - 1;
        const nextTournament: TournamentState = {
          ...activeTournament,
          pointsByPlayer: nextPoints,
          stageWinners: nextStageWinners,
          completed: isLastStage,
        };
        void syncTournamentState(nextTournament);
      }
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
    const trimmed = newPlayerName.trim() || `CPU ${localPlayers.length}`;
    if (localPlayers.length >= 12) return;
    const used = new Set(localPlayers.map((p) => p.color));
    const nextColor =
      PLAYER_COLORS.find((c) => !used.has(c)) ||
      PLAYER_COLORS[localPlayers.length % PLAYER_COLORS.length];
    // Regola 1 giocatore per telefono: ogni avversario aggiunto sullo stesso telefono è un CPU
    setLocalPlayers((prev) =>
      normalizeSinglePhonePlayers([
        ...prev,
        { id: `cpu-${Date.now()}`, name: trimmed, isBot: true, color: nextColor, wins: 0 },
      ])
    );
    setNewPlayerName('');
  };

  const handleSetLocalPlayerCount = (targetCount: number) => {
    const clamped = Math.max(2, Math.min(12, Math.round(targetCount)));
    setLocalPlayers((prev) => {
      const normalized = normalizeSinglePhonePlayers(prev);
      if (normalized.length === clamped) return normalized;
      if (normalized.length > clamped) {
        return normalized.slice(0, clamped);
      }
      const next = [...normalized];
      while (next.length < clamped) {
        const cpuNum = next.length;
        const color = PLAYER_COLORS[next.length % PLAYER_COLORS.length];
        next.push({
          id: `p${cpuNum + 1}`,
          name: `CPU ${cpuNum}`,
          isBot: true,
          color,
          wins: 0,
        });
      }
      return normalizeSinglePhonePlayers(next);
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#121a16] text-[#f4f1ea]">
      {/* Top Bar Contract: Strictly 1 row, 3 zones separated by gap-8 (hidden on mobile during active games to avoid double headers) */}
      <header
        className={`sticky top-0 z-40 bg-[#121a16]/95 backdrop-blur border-b border-stone-800/90 ${
          activeView !== 'HOME' ? 'hidden md:block' : ''
        }`}
      >
        <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-3 sm:gap-8 px-3.5 sm:px-6 py-2.5 sm:py-3.5">
          {/* Zone 1: Brand Title */}
          <button
            onClick={() => void handleLaunchGame('HOME')}
            className="text-base sm:text-xl font-display font-bold tracking-tight text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Tavolo Sociale
          </button>

          {/* Zone 2: Concise single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-300">
            <a
              href="#catalogo-giochi"
              onClick={() => setActiveView('HOME')}
              className={`hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'HOME' ? 'text-amber-300' : ''
              }`}
            >
              Catalogo Giochi
            </a>
            <a
              href="#stanza-multiplayer"
              onClick={() => setActiveView('HOME')}
              className="hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isInOnlineRoom ? `Stanza ${onlineRoom?.roomId}` : 'Modalità & Giocatori'}
            </a>
            <button
              onClick={() => setShowTournamentModal(true)}
              className="inline-flex items-center gap-1.5 hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {activeTournament
                  ? `Torneo (${activeTournament.currentStageIndex + 1}/${activeTournament.stages.length})`
                  : 'Torneo Serata'}
              </span>
            </button>
            <button
              onClick={() => setShowGitHubModal(true)}
              className="hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              GitHub Pages
            </button>
          </nav>

          {/* Zone 3: Quick Table Chip on Mobile + Primary Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowTournamentModal(true)}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                activeTournament
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                  : 'bg-[#16201a] border-stone-700/90 text-stone-200'
              }`}
              title="Torneo Serata"
            >
              <Trophy className="w-3 h-3 text-amber-400" />
              <span>
                {activeTournament
                  ? `${activeTournament.currentStageIndex + 1}/${activeTournament.stages.length}`
                  : 'Torneo'}
              </span>
            </button>
            <a
              href="#stanza-multiplayer"
              onClick={() => setActiveView('HOME')}
              className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#16201a] border border-stone-700/90 text-[11px] font-medium text-stone-200 whitespace-nowrap"
            >
              {isInOnlineRoom ? (
                <>
                  <Wifi className="w-3 h-3 text-emerald-400" />
                  <span className="font-mono-num text-amber-300">{onlineRoom?.roomId}</span>
                </>
              ) : (
                <>
                  <Users className="w-3 h-3 text-amber-400" />
                  <span>Tavolo ({localPlayers.length})</span>
                </>
              )}
            </a>
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Active Online Room Compact Banner (when connected across phones) */}
      {isInOnlineRoom && onlineRoom && (
        <div className="bg-emerald-950/55 border-b border-emerald-700/40 px-3 sm:px-6 py-1.5 sm:py-2">
          <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-100 min-w-0">
              <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">
                <span className="hidden sm:inline">Stanza </span>
                <strong className="font-mono-num text-amber-300">{onlineRoom.roomId}</strong>
                {' · '}
                {onlinePlayersList.length} <span className="hidden xs:inline">tel.</span>
                <span className="hidden md:inline">
                  {' '}({onlinePlayersList.map((p) => p.name).join(', ')})
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold cursor-pointer"
                title="Mostra QR Code d'invito"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR</span>
              </button>
              <button
                onClick={handleCopyInviteLink}
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded bg-emerald-900/75 hover:bg-emerald-800 text-emerald-100 font-medium cursor-pointer"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedInvite ? 'Link Copiato!' : 'Copia Link'}</span>
                <span className="sm:hidden">{copiedInvite ? 'Copiato' : 'Link'}</span>
              </button>
              <button
                onClick={() => void handleLeaveRoom()}
                className="px-2.5 sm:px-3 py-1.5 rounded bg-stone-900/80 hover:bg-red-950/70 text-stone-300 hover:text-red-200 cursor-pointer"
              >
                {isOnlineHost ? 'Chiudi' : 'Esci'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Tournament Top Banner */}
      {activeTournament && (
        <TournamentTopBanner
          tournament={activeTournament}
          players={activePlayers}
          canControl={!isInOnlineRoom || isOnlineHost}
          onOpenModal={() => setShowTournamentModal(true)}
          onAdvanceStage={() => void handleNextTournamentStage()}
        />
      )}

      {/* Main Content Area */}
      <main className="flex-1 pb-safe">
        {activeView === 'TOMBOLA' && (
          <TombolaGame
            players={activePlayers}
            onBackToLobby={() => void handleLaunchGame('HOME')}
            onRecordWin={handleRecordWin}
            onSetLocalPlayerCount={!isInOnlineRoom ? handleSetLocalPlayerCount : undefined}
            onlineRoom={onlineRoom}
            currentUid={authUser?.uid}
            onPushGameState={onlineRoom ? handlePushOnlineGameState : undefined}
            onMutateGameState={onlineRoom ? handleMutateOnlineGameState : undefined}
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
            onPushGameState={onlineRoom ? handlePushOnlineGameState : undefined}
            onMutateGameState={onlineRoom ? handleMutateOnlineGameState : undefined}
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
            onPushGameState={onlineRoom ? handlePushOnlineGameState : undefined}
            onMutateGameState={onlineRoom ? handleMutateOnlineGameState : undefined}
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
            onPushGameState={onlineRoom ? handlePushOnlineGameState : undefined}
            onMutateGameState={onlineRoom ? handleMutateOnlineGameState : undefined}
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
            onPushGameState={onlineRoom ? handlePushOnlineGameState : undefined}
            onMutateGameState={onlineRoom ? handleMutateOnlineGameState : undefined}
          />
        )}

        {activeView === 'HOME' && (
          <div className="max-w-[1280px] mx-auto px-3.5 sm:px-6 py-5 sm:py-12 space-y-10 sm:space-y-16">
            {/* Optional 1-click Invite Notice when arriving via ?stanza= link */}
            {joinCodeInput && !isInOnlineRoom && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-xs sm:text-sm">
                <div className="flex items-center gap-2.5 text-emerald-100">
                  <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Invito per la stanza{' '}
                    <strong className="font-mono-num text-amber-300">{joinCodeInput}</strong>
                  </span>
                </div>
                <a
                  href="#stanza-multiplayer"
                  onClick={() => setPlayMode('ONLINE')}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Entra nella Stanza
                </a>
              </div>
            )}

            {/* Section 1: Clean, Focused Hero (Ultra-compact on mobile so games appear above the fold) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-3 sm:space-y-6">
                <div className="space-y-1.5 sm:space-y-4">
                  <div className="text-[11px] sm:text-sm text-amber-400 font-medium">
                    Sala Giochi Digitale &middot; 1 Giocatore per Smartphone
                  </div>
                  <h1
                    className="text-2xl sm:text-5xl font-display font-bold text-stone-100 leading-[1.14] tracking-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    I grandi classici da tavolo, pronti su ogni schermo.
                  </h1>
                  <p className="text-xs sm:text-base text-stone-300 leading-relaxed max-w-xl">
                    Cartelle della Tombola, obiettivi segreti di WarWorld e ruoli di Maschera Veneziana restano privati sul tuo dispositivo, in stanza online o contro avversari CPU.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 pt-0.5">
                  <a
                    href="#catalogo-giochi"
                    className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-6 min-h-[42px] sm:min-h-[44px] py-2 sm:py-3 rounded-lg brass-plaque hover:brightness-110 font-bold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                    <span>Esplora i 5 Giochi</span>
                  </a>
                  <a
                    href="#stanza-multiplayer"
                    onClick={() => setPlayMode('ONLINE')}
                    className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-5 min-h-[42px] sm:min-h-[44px] py-2 sm:py-3 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 text-stone-100 font-medium text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
                    <span>{isInOnlineRoom ? `Stanza ${onlineRoom?.roomId}` : 'Crea o Entra in Stanza'}</span>
                  </a>
                </div>

                <div className="hidden sm:flex pt-4 border-t border-stone-800/80 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
                  <span>Accesso libero</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Regole ufficiali</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>App installabile (PWA)</span>
                </div>
              </div>

              {/* Hero Visual (Displayed from sm+ so mobile immediately shows the 5 games above the fold) */}
              <div className="hidden sm:block lg:col-span-6">
                <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden border border-stone-800 bg-[#16201a] relative shadow-2xl">
                  {!brokenImages['hero'] ? (
                    <img
                      src={HERO_IMAGE}
                      alt="Tavolo da gioco in legno di noce con pedine, dadi in ottone e carte"
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenImages((prev) => ({ ...prev, hero: true }))}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-baize-felt flex items-center justify-center">
                      <Dices className="w-16 h-16 text-amber-500/40" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121a16]/50 via-transparent to-transparent pointer-events-none" />
                </div>
              </div>
            </section>

            {/* Section 2: Catalogo Giochi (Horizontal App-Cards on Mobile, 3-Col Vertical Cards on Desktop) */}
            <section id="catalogo-giochi" className="space-y-3 sm:space-y-6 scroll-mt-20">
              <div className="flex flex-wrap items-end justify-between gap-2 pb-2.5 sm:pb-4 border-b border-stone-800/80">
                <div className="space-y-0.5">
                  <h2 className="text-lg sm:text-3xl font-display font-bold text-stone-100">
                    Catalogo Giochi
                  </h2>
                  {isInOnlineRoom && (
                    <p className="text-xs sm:text-sm text-emerald-400">
                      Stanza {onlineRoom?.roomId} attiva ({onlinePlayersList.length} partecipanti collegati)
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTournamentModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {activeTournament
                        ? `Torneo (${activeTournament.currentStageIndex + 1}/${activeTournament.stages.length})`
                        : 'Torneo Serata'}
                    </span>
                  </button>

                  <a
                    href="#stanza-multiplayer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-[#16201a] hover:bg-stone-800 border border-stone-800 text-xs font-medium text-stone-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {isInOnlineRoom
                        ? `Stanza (${onlinePlayersList.length})`
                        : `Modalità & Tavolo (${localPlayers.length})`}
                    </span>
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-6">
                {CATALOG_GAMES.map((game) => (
                  <article
                    key={game.id}
                    className="group rounded-xl bg-[#16201a] border border-stone-800/90 hover:border-amber-500/60 transition-colors overflow-hidden flex flex-col justify-between p-2.5 sm:p-0 gap-2.5 sm:gap-0"
                  >
                    <div className="flex sm:block gap-3 items-start">
                      {/* Thumbnail on mobile (w-22 square), Banner on sm+ */}
                      <div className="w-20 h-20 sm:w-full sm:h-auto sm:aspect-[16/10] rounded-lg sm:rounded-none bg-[#101814] relative overflow-hidden shrink-0 border border-stone-800/80 sm:border-0">
                        {!brokenImages[game.id] ? (
                          <img
                            src={game.imagePath}
                            alt={game.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                            }
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-baize-felt">
                            <Sparkles className="w-7 h-7 sm:w-10 sm:h-10 text-amber-500/40" />
                          </div>
                        )}
                        <div className="hidden sm:block absolute inset-0 bg-gradient-to-t from-[#16201a] via-transparent to-transparent opacity-80" />
                      </div>

                      <div className="min-w-0 flex-1 sm:p-5 space-y-1 sm:space-y-2.5">
                        <div className="text-[10px] sm:text-xs text-amber-400/95 font-medium truncate">
                          <span>{game.category}</span>
                          <span className="mx-1.5 text-stone-600" aria-hidden="true">&middot;</span>
                          <span className="text-stone-400">{game.playersRange}</span>
                          <span className="mx-1.5 text-stone-600" aria-hidden="true">&middot;</span>
                          <span className="text-stone-400">{game.duration}</span>
                        </div>

                        <h3 className="text-base sm:text-xl font-display font-bold text-stone-100 leading-snug truncate sm:whitespace-normal">
                          {game.title}
                        </h3>

                        <p className="text-xs sm:text-sm text-stone-300/90 leading-snug sm:leading-relaxed line-clamp-2">
                          {game.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:px-5 sm:pb-5 sm:pt-1">
                      <button
                        type="button"
                        onClick={() => void handleLaunchGame(game.id)}
                        className="flex-1 flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[44px] py-2 sm:py-2.5 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-stone-950 font-semibold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {isInOnlineRoom
                            ? `Avvia (${onlinePlayersList.length})`
                            : 'Gioca'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedRulesGame(game)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[44px] px-3 rounded-lg bg-[#101814] hover:bg-stone-800 border border-stone-700/90 text-stone-200 hover:text-amber-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        title={`Regole di ${game.title}`}
                      >
                        <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                        <span>Regole</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Section 3: Tavolo & Stanze Online (Singolo livello, pulito e ordinato) */}
            <section
              id="stanza-multiplayer"
              className="rounded-2xl bg-[#16201a] border border-stone-800/90 p-4 sm:p-8 space-y-5 sm:space-y-6 scroll-mt-20"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-800/80">
                <div className="space-y-1">
                  <h2 className="text-2xl font-display font-bold text-stone-100">
                    Modalità e Giocatori
                  </h2>
                  <p className="text-sm text-stone-400">
                    {playMode === 'ONLINE'
                      ? 'Stanza multi-dispositivo sincronizzata in tempo reale.'
                      : 'Partita su questo dispositivo contro avversari CPU.'}
                  </p>
                </div>

                {/* Segmented Switcher: Online vs Local */}
                <div className="flex items-center gap-1 p-1 bg-[#101814] rounded-lg border border-stone-800">
                  <button
                    onClick={() => setPlayMode('ONLINE')}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      playMode === 'ONLINE'
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    <span>Stanza Online</span>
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
                    <span>Locale vs CPU</span>
                  </button>
                </div>
              </div>

              {roomError && (
                <div className="p-3.5 rounded-lg bg-red-950/45 border border-red-600/50 text-xs text-red-200">
                  {roomError}
                </div>
              )}

              {playMode === 'ONLINE' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:divide-x lg:divide-stone-800/80">
                  {/* Left: Auth + Create/Join Room */}
                  <div className="lg:col-span-6 space-y-5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-stone-200">
                        {authUser ? `Account: ${authUser.displayName || 'Connesso'}` : 'Accesso richiesto per le stanze online'}
                      </span>
                      {authUser ? (
                        <button
                          onClick={() => void signOut(auth)}
                          className="inline-flex items-center gap-1.5 text-xs text-stone-400 hover:text-red-300 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Esci</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Accedi con Google</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="online-nickname" className="block text-xs text-stone-400">
                        Il tuo nome al tavolo
                      </label>
                      <input
                        id="online-nickname"
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        maxLength={30}
                        placeholder="Inserisci il tuo nome..."
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#101814] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {!isInOnlineRoom ? (
                      <div className="space-y-4 pt-1">
                        <button
                          disabled={roomBusy}
                          onClick={() => void handleCreateRoom()}
                          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-semibold text-sm transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{authUser ? 'Crea Nuova Stanza' : 'Accedi e Crea Stanza'}</span>
                        </button>

                        <form onSubmit={(e) => void handleJoinRoom(e)} className="pt-4 border-t border-stone-800/80 space-y-2">
                          <label htmlFor="join-room-code" className="block text-xs text-stone-400">
                            Hai già un codice invito?
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="join-room-code"
                              type="text"
                              value={joinCodeInput}
                              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                              placeholder="Codice stanza..."
                              maxLength={32}
                              className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#101814] border border-stone-700 font-mono-num text-sm text-amber-300 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="submit"
                              disabled={roomBusy || !joinCodeInput.trim()}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <DoorOpen className="w-4 h-4" />
                              <span>Entra</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-stone-800/80 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-stone-400">Codice Stanza attivo</span>
                          <span className="text-lg font-mono-num font-bold text-amber-300">
                            {onlineRoom?.roomId}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowQrModal(true)}
                            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
                          >
                            <QrCode className="w-4 h-4" />
                            <span>QR Code Tavolo</span>
                          </button>
                          <button
                            onClick={handleCopyInviteLink}
                            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer whitespace-nowrap"
                          >
                            {copiedInvite ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                            <span>{copiedInvite ? 'Link Copiato!' : 'Condividi Link'}</span>
                          </button>
                          <button
                            onClick={() => void handleLeaveRoom()}
                            className="px-3.5 py-2.5 rounded-lg bg-stone-900 hover:bg-red-950/60 border border-stone-700 text-stone-300 hover:text-red-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            {isOnlineHost ? 'Chiudi Stanza' : 'Esci'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Connected Phones Roster or Expandable 3-Step Guide on mobile */}
                  <div className="lg:col-span-6 lg:pl-8">
                    {isInOnlineRoom ? (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-display font-semibold text-stone-100">
                            Giocatori collegati ({onlinePlayersList.length}/12)
                          </h3>
                          <span className="text-xs font-mono-num text-emerald-400">
                            In diretta
                          </span>
                        </div>
                        <div className="divide-y divide-stone-800/70">
                          {onlinePlayersList.map((player, idx) => (
                            <div
                              key={player.id}
                              className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num font-bold text-xs shrink-0 ${
                                    COLOR_DOT_CLASSES[player.color]
                                  }`}
                                >
                                  {String(idx + 1).padStart(2, '0')}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-stone-100 truncate">
                                    {player.name} {player.id === authUser?.uid ? '(Tu)' : ''}
                                  </div>
                                  <div className="text-xs text-stone-400 font-mono-num">
                                    {player.id === onlineRoom?.hostUid ? 'Organizzatore' : 'Ospite'} &middot; {player.wins} vittorie
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <MobileCollapsible
                        title="Come funziona la Stanza Online"
                        summary="3 passi · Codice stanza, invito rapido, schermo privato"
                        defaultOpen={false}
                        alwaysOpenOn="lg"
                        className="rounded-xl bg-[#101814] lg:bg-transparent border border-stone-800 lg:border-0"
                        headerClassName="px-3.5 py-2.5 lg:px-0 lg:py-0 lg:mb-3"
                        bodyClassName="px-3.5 pb-3.5 lg:px-0 lg:pb-0"
                      >
                        <ol className="divide-y divide-stone-800/70 text-sm text-stone-300">
                          <li className="py-2.5 first:pt-0 space-y-1">
                            <div className="text-xs font-mono-num text-amber-400">01. Genera il codice</div>
                            <p className="text-xs text-stone-300 leading-relaxed">
                              L’organizzatore accede con Google e apre una nuova stanza.
                            </p>
                          </li>
                          <li className="py-2.5 space-y-1">
                            <div className="text-xs font-mono-num text-amber-400">02. Condividi l’invito</div>
                            <p className="text-xs text-stone-300 leading-relaxed">
                              Gli amici aprono il link o inseriscono il codice dal proprio telefono.
                            </p>
                          </li>
                          <li className="py-2.5 last:pb-0 space-y-1">
                            <div className="text-xs font-mono-num text-amber-400">03. Giocate insieme</div>
                            <p className="text-xs text-stone-300 leading-relaxed">
                              L’organizzatore avvia uno dei 5 giochi per tutti i partecipanti collegati.
                            </p>
                          </li>
                        </ol>
                      </MobileCollapsible>
                    )}
                  </div>
                </div>
              ) : (
                /* SINGLE-PHONE LOCAL MODE: Strictly 1 Human (This Phone) + CPU Opponents */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:divide-x lg:divide-stone-800/80">
                  <div className="lg:col-span-5 space-y-5">
                    <div className="p-3.5 rounded-xl bg-[#101814] border border-amber-500/40 text-xs text-stone-300 space-y-1">
                      <div className="font-semibold text-amber-300">
                        1 Singolo Giocatore Umano per Dispositivo
                      </div>
                      <p className="leading-relaxed text-stone-400">
                        In modalità locale giochi contro avversari controllati dalla CPU. Per sfidare altri amici umani usa la scheda <strong className="text-emerald-400">Stanza Online</strong>.
                      </p>
                    </div>

                    {/* Your Personal Identity on This Phone */}
                    {localPlayers[0] && (
                      <div className="space-y-1.5">
                        <label htmlFor="local-owner-name" className="block text-xs text-stone-400">
                          Il tuo nome
                        </label>
                        <input
                          id="local-owner-name"
                          type="text"
                          value={localPlayers[0].name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLocalPlayers((prev) =>
                              prev.map((p, idx) => (idx === 0 ? { ...p, name: val, isBot: false } : p))
                            );
                          }}
                          placeholder="Inserisci il tuo nome..."
                          maxLength={20}
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#101814] border border-amber-500/60 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    )}

                    <form onSubmit={handleAddLocalPlayer} className="space-y-3 pt-3 border-t border-stone-800/80">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-display font-semibold text-stone-100">
                          Giocatori al tavolo ({localPlayers.length}/12 posti)
                        </h3>
                        <div className="flex items-center gap-1">
                          {[2, 4, 6, 8, 12].map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => handleSetLocalPlayerCount(cnt)}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold cursor-pointer transition-colors ${
                                localPlayers.length === cnt
                                  ? 'bg-amber-500 text-stone-950'
                                  : 'bg-[#101814] border border-stone-700 text-stone-300 hover:border-amber-500/60'
                              }`}
                            >
                              {cnt}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newPlayerName}
                          onChange={(e) => setNewPlayerName(e.target.value)}
                          placeholder="Etichetta CPU (opzionale)..."
                          maxLength={20}
                          className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#101814] border border-stone-700 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="submit"
                          disabled={localPlayers.length >= 12}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Aggiungi</span>
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="lg:col-span-7 lg:pl-8 divide-y divide-stone-800/70">
                    {localPlayers.map((player, index) => {
                      const isPhoneOwner = index === 0;
                      return (
                        <div
                          key={player.id}
                          className="flex items-center justify-between py-3 first:pt-0 last:pb-0 gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono-num font-bold text-xs shrink-0 ${
                                COLOR_DOT_CLASSES[player.color]
                              }`}
                            >
                              {String(index + 1).padStart(2, '0')}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-stone-100 truncate">
                                {player.name || 'Giocatore'} {isPhoneOwner ? '(Tu)' : ''}
                              </div>
                              <div className="text-xs text-stone-400 font-mono-num">
                                {isPhoneOwner ? 'Umano' : 'CPU'} &middot; {player.wins} vittorie
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className="p-2 rounded-lg bg-[#101814] border border-stone-800 text-stone-300"
                              title={isPhoneOwner ? 'Tu' : 'Avversario CPU'}
                            >
                              {isPhoneOwner ? (
                                <User className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <Bot className="w-4 h-4 text-amber-400" />
                              )}
                            </span>
                            {!isPhoneOwner && (
                              <button
                                type="button"
                                disabled={localPlayers.length <= 2}
                                onClick={() =>
                                  setLocalPlayers((prev) => prev.filter((p) => p.id !== player.id))
                                }
                                className="p-2 rounded-lg bg-[#101814] hover:bg-red-950/60 border border-stone-800 text-stone-400 hover:text-red-300 disabled:opacity-30 cursor-pointer"
                                title="Rimuovi avversario CPU"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer
        className={`border-t border-stone-800/80 py-6 px-4 sm:px-6 mt-12 ${
          activeView !== 'HOME' ? 'hidden md:block' : ''
        }`}
      >
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-stone-400">
          <div>
            Tavolo Sociale PWA &middot; Giochi di società gratuiti
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button onClick={() => void handleLaunchGame('TOMBOLA')} className="hover:text-amber-300 cursor-pointer">
              Tombola
            </button>
            <button onClick={() => void handleLaunchGame('RISICO')} className="hover:text-amber-300 cursor-pointer">
              WarWorld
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
            <button onClick={() => setShowGitHubModal(true)} className="hover:text-amber-300 cursor-pointer">
              Guida GitHub Pages
            </button>
          </div>
        </div>
      </footer>

      {/* Game Rules Mobile Bottom-Sheet / Popup Modal */}
      {selectedRulesGame && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedRulesGame(null)}
        >
          <div
            className="animate-sheet-up w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#16201a] border-t sm:border border-stone-700 shadow-2xl overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-11 h-1.5 bg-stone-600/80 rounded-full mx-auto mt-2.5 sm:hidden" />

            <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-stone-800 bg-[#101814]">
              <div className="min-w-0">
                <div className="text-[11px] text-amber-400 font-medium">
                  {selectedRulesGame.category} &middot; {selectedRulesGame.playersRange} &middot; {selectedRulesGame.duration}
                </div>
                <h3 className="text-base sm:text-lg font-display font-bold text-stone-100 truncate">
                  {selectedRulesGame.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedRulesGame(null)}
                className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Chiudi</span>
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <p className="text-xs sm:text-sm text-stone-200 leading-relaxed">
                {selectedRulesGame.description}
              </p>

              <div className="rounded-xl bg-[#101814] border border-stone-800 p-3.5 space-y-2">
                <div className="text-xs font-display font-bold text-amber-300">
                  Punti chiave del regolamento
                </div>
                <ul className="space-y-2 text-xs text-stone-300">
                  {selectedRulesGame.rulesSummary.map((rule, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => {
                  const targetId = selectedRulesGame.id;
                  setSelectedRulesGame(null);
                  void handleLaunchGame(targetId);
                }}
                className="w-full flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  {isInOnlineRoom
                    ? `Avvia ${selectedRulesGame.title} per la Stanza`
                    : `Gioca a ${selectedRulesGame.title}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <TableQuickReactions
        players={activePlayers}
        myPlayerId={
          isInOnlineRoom
            ? authUser?.uid || 'p1'
            : localPlayers[0]?.id || 'p1'
        }
        myPlayerName={
          isInOnlineRoom
            ? onlinePlayersList.find((p) => p.id === authUser?.uid)?.name || nickname || 'Giocatore'
            : localPlayers[0]?.name || 'Giocatore'
        }
        isOnline={isInOnlineRoom}
        remoteReaction={remoteReaction}
        onBroadcastReaction={handleSendOnlineReaction}
      />

      {onlineRoom && (
        <RoomQrModal
          isOpen={showQrModal}
          onClose={() => setShowQrModal(false)}
          roomId={onlineRoom.roomId}
          playerCount={onlinePlayersList.length}
        />
      )}

      <TournamentModal
        isOpen={showTournamentModal}
        onClose={() => setShowTournamentModal(false)}
        players={activePlayers}
        tournament={activeTournament}
        canControl={!isInOnlineRoom || isOnlineHost}
        onStartTournament={(title, stages) => void handleStartTournament(title, stages)}
        onLaunchStage={(stageIdx) => void handleLaunchTournamentStage(stageIdx)}
        onEndTournament={() => void handleEndTournament()}
      />

      <OfflineIndicator />
      <GitHubDeployModal isOpen={showGitHubModal} onClose={() => setShowGitHubModal(false)} />
    </div>
  );
}
