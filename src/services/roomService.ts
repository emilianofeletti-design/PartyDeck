import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  setDoc,
  writeBatch,
  runTransaction,
  arrayUnion,
  arrayRemove,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { PlayerColor } from '../types/game';

export type RoomGameType =
  | 'LOBBY'
  | 'TOMBOLA'
  | 'RISICO'
  | 'CODICE_SEGRETO'
  | 'MASCHERA_VENEZIANA'
  | 'CAROVANA_TRIVIA';

export interface OnlineRoomDoc {
  roomId: string;
  hostUid: string;
  hostName: string;
  activeGame: RoomGameType;
  status: 'open' | 'playing' | 'closed';
  memberUids: string[];
  gameState: Record<string, unknown>;
}

export interface OnlineMemberDoc {
  uid: string;
  roomId: string;
  displayName: string;
  color: PlayerColor;
  isHost: boolean;
  wins: number;
}

export interface OnlineSecretDoc {
  uid: string;
  roomId: string;
  gameType: Exclude<RoomGameType, 'LOBBY'>;
  payload: Record<string, unknown>;
}

const ROOM_CODE_REGEX = /^[a-zA-Z0-9_-]{4,32}$/;
const AVAILABLE_COLORS: PlayerColor[] = ['red', 'blue', 'amber', 'emerald', 'purple', 'cyan'];

export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.trim().slice(0, 30);
  return cleaned.length > 0 ? cleaned : 'Giocatore';
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `TAVOLO-${num}`;
}

export async function createOnlineRoom(
  hostUid: string,
  hostDisplayName: string
): Promise<string> {
  const roomId = generateRoomCode();
  const safeName = sanitizeDisplayName(hostDisplayName);
  const path = `rooms/${roomId}`;

  try {
    const batch = writeBatch(db);
    const roomRef = doc(db, 'rooms', roomId);
    const memberRef = doc(db, 'rooms', roomId, 'members', hostUid);

    batch.set(roomRef, {
      roomId,
      hostUid,
      hostName: safeName,
      activeGame: 'LOBBY',
      status: 'open',
      memberUids: [hostUid],
      gameState: {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(memberRef, {
      uid: hostUid,
      roomId,
      displayName: safeName,
      color: 'red',
      isHost: true,
      wins: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinOnlineRoom(
  rawRoomCode: string,
  uid: string,
  displayName: string
): Promise<{ roomId: string; alreadyMember: boolean }> {
  const roomId = sanitizeRoomCode(rawRoomCode);
  if (!ROOM_CODE_REGEX.test(roomId)) {
    throw new Error('Codice stanza non valido (usa almeno 4 caratteri alfanumerici).');
  }

  const path = `rooms/${roomId}`;
  try {
    const roomRef = doc(db, 'rooms', roomId);
    const snap = await getDoc(roomRef);

    if (!snap.exists()) {
      throw new Error(`La stanza "${roomId}" non esiste. Verifica il codice con chi l'ha creata.`);
    }

    const data = snap.data() as OnlineRoomDoc;
    if (data.status === 'closed') {
      throw new Error('Questa stanza è stata chiusa dall’organizzatore.');
    }

    if (data.memberUids.includes(uid)) {
      return { roomId, alreadyMember: true };
    }

    if (data.memberUids.length >= 12) {
      throw new Error('La stanza ha già raggiunto il limite massimo di 12 giocatori.');
    }

    const color = AVAILABLE_COLORS[data.memberUids.length % AVAILABLE_COLORS.length];
    const safeName = sanitizeDisplayName(displayName);

    const batch = writeBatch(db);
    batch.update(roomRef, {
      memberUids: arrayUnion(uid),
      updatedAt: serverTimestamp(),
    });

    const memberRef = doc(db, 'rooms', roomId, 'members', uid);
    batch.set(memberRef, {
      uid,
      roomId,
      displayName: safeName,
      color,
      isHost: false,
      wins: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { roomId, alreadyMember: false };
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveOnlineRoom(
  roomId: string,
  uid: string,
  isHost: boolean
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    const roomRef = doc(db, 'rooms', roomId);
    if (isHost) {
      await updateDoc(roomRef, {
        status: 'closed',
        updatedAt: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.update(roomRef, {
        memberUids: arrayRemove(uid),
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'rooms', roomId, 'members', uid));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function switchRoomGame(
  roomId: string,
  activeGame: RoomGameType,
  initialGameState: Record<string, unknown> = {}
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      activeGame,
      status: activeGame === 'LOBBY' ? 'open' : 'playing',
      gameState: initialGameState,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRoomGameState(
  roomId: string,
  gameState: Record<string, unknown>
): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      gameState,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function mutateRoomGameState(
  roomId: string,
  mutator: (current: Record<string, unknown>) => Record<string, unknown> | null
): Promise<Record<string, unknown> | null> {
  const path = `rooms/${roomId}`;
  try {
    const roomRef = doc(db, 'rooms', roomId);
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error('La stanza non esiste più.');
      }
      const data = snap.data() as OnlineRoomDoc;
      if (data.status === 'closed') {
        throw new Error('La stanza è stata chiusa.');
      }
      const current = (data.gameState || {}) as Record<string, unknown>;
      const next = mutator(current);
      if (!next) return null;
      tx.update(roomRef, {
        gameState: next,
        updatedAt: serverTimestamp(),
      });
      return next;
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function dealPlayerSecret(
  roomId: string,
  targetUid: string,
  gameType: Exclude<RoomGameType, 'LOBBY'>,
  payload: Record<string, unknown>
): Promise<void> {
  const path = `rooms/${roomId}/secrets/${targetUid}`;
  try {
    await setDoc(doc(db, 'rooms', roomId, 'secrets', targetUid), {
      uid: targetUid,
      roomId,
      gameType,
      payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordOnlineMemberWin(
  roomId: string,
  targetUid: string,
  currentWins: number
): Promise<void> {
  const path = `rooms/${roomId}/members/${targetUid}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'members', targetUid), {
      wins: currentWins + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToRoom(
  roomId: string,
  onData: (room: OnlineRoomDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `rooms/${roomId}`;
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData(snap.data() as OnlineRoomDoc);
      }
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged by handleFirestoreError
      }
    }
  );
}

export function subscribeToMember(
  roomId: string,
  memberUid: string,
  onData: (member: OnlineMemberDoc | null) => void
): Unsubscribe {
  const path = `rooms/${roomId}/members/${memberUid}`;
  return onSnapshot(
    doc(db, 'rooms', roomId, 'members', memberUid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineMemberDoc) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged by handleFirestoreError
      }
    }
  );
}

export function subscribeToMySecret(
  roomId: string,
  myUid: string,
  onData: (secret: OnlineSecretDoc | null) => void
): Unsubscribe {
  const path = `rooms/${roomId}/secrets/${myUid}`;
  return onSnapshot(
    doc(db, 'rooms', roomId, 'secrets', myUid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineSecretDoc) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged by handleFirestoreError
      }
    }
  );
}
