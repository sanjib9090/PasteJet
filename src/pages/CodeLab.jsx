import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { db } from '../firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { hashPassword, isPasswordProtected, verifyPassword } from '../lib/passwords';
import { copyToClipboard } from '../lib/clipboard';
import { generateCode, isCompleteCode, normalizeCode } from '../lib/codes';
import {
  DEFAULT_CODELAB_LANGUAGE,
  canRunCodeLabLanguage,
  getCodeLabLanguage,
  getRoomCreatedAt,
  isRoomPrivate,
} from '../lib/codelab';
import { toDate } from '../lib/dates';
import { cn } from '../lib/utils';
import Header from './lab/Header';
import CodeEditor from './lab/CodeEditor';
import Chat from './lab/Chat';
import AudioChat from './lab/AudioChat';
import ManageMembersModal from './lab/ManageMembersModal';
import RoomSettingsModal from './lab/RoomSettingsModal';
import VersionHistoryModal from './lab/VersionhistoryModal';
import CreateRoomForm from './lab/CreateRoomForm';
import JoinRoomForm from './lab/JoinRoomForm';
import ActiveRooms from './lab/ActiveRooms';

const SYNC_DEBOUNCE_MS = 350;
const SYNC_RETRY_MS = 2500;
const CURSOR_WRITE_DELAY_MS = 400;
const CURSOR_STALE_MS = 5 * 60 * 1000;
const EXECUTION_TIMEOUT_MS = 20_000;
const AUTO_VERSION_INTERVAL_MS = 5 * 60 * 1000;
const MAX_CODE_BYTES = 900_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_RUNNER_URL =
  import.meta.env.VITE_CODE_RUNNER_URL || 'https://pastejetbackend.onrender.com/execute';

const TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

const NOTICE_CLASSES = {
  error: 'border-danger/25 bg-danger/10 text-danger',
  success: 'border-success/25 bg-success/10 text-success',
  info: 'border-border bg-surface-2 text-text',
};

function byteLength(value) {
  if (TEXT_ENCODER) return TEXT_ENCODER.encode(value).length;
  return new Blob([value]).size;
}

function friendlyRoomError(error, fallback) {
  const code = error?.code || '';
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'network-request-failed' ||
    code === 'failed-precondition'
  ) {
    return new Error('You appear to be offline. Check your connection and try again.');
  }
  if (code === 'resource-exhausted') {
    return new Error('That room is too large to save. Trim some code and try again.');
  }
  return new Error(fallback || 'Something went wrong. Try again.');
}

async function withRetry(operation, attempts = 3, baseDelay = 700) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      await new Promise((resolve) => setTimeout(resolve, baseDelay * attempt));
    }
  }
  throw lastError;
}

function sortRoomsNewestFirst(roomList) {
  return [...roomList].sort((a, b) => {
    const aTime = toDate(getRoomCreatedAt(a))?.getTime() || 0;
    const bTime = toDate(getRoomCreatedAt(b))?.getTime() || 0;
    if (bTime !== aTime) return bTime - aTime;
    return String(b.room_id).localeCompare(String(a.room_id));
  });
}

async function writeVersionSnapshot(roomId, content, savedBy) {
  await addDoc(collection(db, 'rooms', roomId, 'version_history'), {
    content,
    saved_by: savedBy,
    timestamp: Date.now(),
  });
}

function NoticeBanner({ notice, onDismiss }) {
  if (!notice) return null;
  const Icon = notice.tone === 'error' ? AlertCircle : notice.tone === 'success' ? CheckCircle2 : Info;
  return (
    <div
      role={notice.tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'mb-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] leading-relaxed',
        NOTICE_CLASSES[notice.tone] || NOTICE_CLASSES.info,
      )}
    >
      <p className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{notice.message}</span>
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="-mr-1 -mt-0.5 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function CodeLab() {
  const { user } = useAuth();
  const userId = user?.email || '';
  const displayName = user?.displayName || user?.email || '';
  const navigate = useNavigate();
  const location = useLocation();

  const [rooms, setRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState('');
  const [currentRoom, setCurrentRoom] = useState(null);
  const [code, setCode] = useState('');
  const [syncState, setSyncState] = useState('saved');
  const [execution, setExecution] = useState({ output: '', error: '' });
  const [isExecuting, setIsExecuting] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [cursors, setCursors] = useState({});
  const [versionHistory, setVersionHistory] = useState([]);
  const [showChat, setShowChat] = useState(false);
  const [showManageMembers, setShowManageMembers] = useState(false);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [joinPrefill, setJoinPrefill] = useState(null);
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState(null);

  const currentRoomRef = useRef(null);
  const membersRef = useRef([]);
  const loadRoomsRef = useRef(null);
  const roomIdRef = useRef(null);
  const codeRef = useRef('');
  const editSeqRef = useRef(0);
  const lastSyncedSeqRef = useRef(0);
  const pendingWriteRef = useRef(false);
  const writingRef = useRef(false);
  const pendingTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const pendingCursorRef = useRef(null);
  const cursorTimerRef = useRef(null);
  const runAbortRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const copiedTimerRef = useRef(null);
  const leavingRef = useRef(false);
  const urlSearchDoneRef = useRef('');
  const roomsRequestRef = useRef(0);
  const joinNonceRef = useRef(0);

  currentRoomRef.current = currentRoom;
  membersRef.current = members;
  const roomId = currentRoom?.room_id || '';
  const isOwner = Boolean(currentRoom && userId && currentRoom.created_by === userId);

  const dismissNotice = useCallback(() => {
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = null;
    setNotice(null);
  }, []);

  const showNotice = useCallback((message, tone = 'info') => {
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = null;
    setNotice({ message, tone });
    if (tone !== 'error') {
      noticeTimerRef.current = setTimeout(() => {
        noticeTimerRef.current = null;
        setNotice(null);
      }, 4000);
    }
  }, []);

  const clearSyncTimers = useCallback(() => {
    clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = null;
    clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
  }, []);

  const exitRoom = useCallback(
    (options = {}) => {
      const { notice: nextNotice = '', tone = 'info' } = options || {};
      const oldRoomId = roomIdRef.current;

      clearSyncTimers();
      pendingWriteRef.current = false;
      writingRef.current = false;
      editSeqRef.current = 0;
      lastSyncedSeqRef.current = 0;
      codeRef.current = '';
      roomIdRef.current = null;

      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      pendingCursorRef.current = null;

      if (runAbortRef.current) {
        runAbortRef.current.abort();
        runAbortRef.current = null;
      }
      if (oldRoomId && userId) {
        deleteDoc(doc(db, 'rooms', oldRoomId, 'cursors', userId)).catch(() => {});
      }

      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setCopied('');

      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
      setNotice(null);

      setCurrentRoom(null);
      setCode('');
      setSyncState('saved');
      setChatMessages([]);
      setMembers([]);
      setCursors({});
      setVersionHistory([]);
      setExecution({ output: '', error: '' });
      setIsExecuting(false);
      setShowChat(false);
      setShowManageMembers(false);
      setShowRoomSettings(false);
      setShowVersionHistory(false);
      setJoinPrefill(null);

      navigate('/codelab', { replace: true });
      if (nextNotice) showNotice(nextNotice, tone);
      if (loadRoomsRef.current) loadRoomsRef.current();
    },
    [clearSyncTimers, navigate, showNotice, userId],
  );

  const scheduleSync = (delay = SYNC_DEBOUNCE_MS) => {
    clearTimeout(pendingTimerRef.current);
    clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      if (flushCodeRef.current) flushCodeRef.current();
    }, delay);
  };

  const flushCode = async () => {
    const targetRoomId = roomIdRef.current;
    if (!targetRoomId || !pendingWriteRef.current) return;
    if (writingRef.current) {
      if (!retryTimerRef.current) {
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (flushCodeRef.current) flushCodeRef.current();
        }, 100);
      }
      return;
    }

    clearSyncTimers();
    const seqAtStart = editSeqRef.current;
    const value = codeRef.current;
    writingRef.current = true;
    setSyncState('saving');

    try {
      await updateDoc(doc(db, 'rooms', targetRoomId), { content: value });
      if (roomIdRef.current !== targetRoomId) return;
      lastSyncedSeqRef.current = seqAtStart;
      if (editSeqRef.current === seqAtStart) {
        pendingWriteRef.current = false;
        setSyncState('saved');
      } else {
        pendingWriteRef.current = true;
        setSyncState('saving');
        scheduleSync(SYNC_DEBOUNCE_MS);
      }
    } catch (error) {
      console.warn('Could not save room code', error);
      if (roomIdRef.current === targetRoomId) {
        pendingWriteRef.current = true;
        setSyncState('error');
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (flushCodeRef.current) flushCodeRef.current();
        }, SYNC_RETRY_MS);
      }
    } finally {
      if (roomIdRef.current === targetRoomId) writingRef.current = false;
    }
  };

  const flushCodeRef = useRef(null);
  const scheduleSyncRef = useRef(null);
  flushCodeRef.current = flushCode;
  scheduleSyncRef.current = scheduleSync;

  const enterRoom = useCallback(
    (room) => {
      const nextRoomId = room?.room_id;
      if (!nextRoomId) return;

      clearSyncTimers();
      pendingWriteRef.current = false;
      writingRef.current = false;
      editSeqRef.current = 0;
      lastSyncedSeqRef.current = 0;
      const initialCode = typeof room.content === 'string' ? room.content : '';
      codeRef.current = initialCode;
      roomIdRef.current = nextRoomId;

      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      pendingCursorRef.current = null;
      if (runAbortRef.current) {
        runAbortRef.current.abort();
        runAbortRef.current = null;
      }
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;

      setNotice(null);
      setCopied('');
      setCode(initialCode);
      setSyncState('saved');
      setCurrentRoom({ ...room, room_id: nextRoomId, content: initialCode });
      setChatMessages([]);
      setMembers([]);
      setCursors({});
      setVersionHistory([]);
      setExecution({ output: '', error: '' });
      setIsExecuting(false);
      setShowChat(false);
      setShowManageMembers(false);
      setShowRoomSettings(false);
      setShowVersionHistory(false);
      setJoinPrefill(null);

      navigate('/codelab', { replace: true });
    },
    [clearSyncTimers, navigate],
  );

  const joinRoom = useCallback(
    async (room, password = '') => {
      if (!userId) throw new Error('Sign in to join a room.');
      const targetRoomId = room?.room_id;
      if (!targetRoomId) throw new Error('That room code is not valid.');
      if (room.is_active === false) throw new Error(`Room ${targetRoomId} has ended.`);

      const owner = room.created_by === userId;
      let isMember = owner;
      if (!owner) {
        try {
          const memberSnap = await getDoc(doc(db, 'rooms', targetRoomId, 'members', userId));
          isMember = memberSnap.exists();
        } catch (error) {
          throw friendlyRoomError(error, 'Could not check your access to that room. Try again.');
        }
      }

      if (!isMember) {
        if (isPasswordProtected(room)) {
          if (!password) {
            throw new Error(
              isRoomPrivate(room)
                ? 'That room is private. Enter its room password to join.'
                : 'That room needs a password to join.',
            );
          }
          const valid = await verifyPassword(password, room);
          if (!valid) throw new Error('That room password is incorrect.');
        } else if (isRoomPrivate(room)) {
          throw new Error('That room is private. Ask the owner to add you as a member.');
        }
      }

      try {
        await setDoc(
          doc(db, 'rooms', targetRoomId, 'members', userId),
          {
            email: userId,
            role: owner ? 'owner' : 'member',
            joined_at: new Date().toISOString(),
          },
          { merge: true },
        );
      } catch (error) {
        throw friendlyRoomError(error, 'Could not join that room right now. Try again.');
      }

      enterRoom({ ...room, room_id: targetRoomId });
    },
    [enterRoom, userId],
  );

  const createRoom = useCallback(
    async ({
      name,
      language = DEFAULT_CODELAB_LANGUAGE,
      isPrivate = false,
      password = '',
      roomId: presetRoomId = '',
    }) => {
      if (!userId) throw new Error('Sign in to create a room.');
      const trimmedName = String(name || '').trim();
      if (!trimmedName) throw new Error('Give the room a name.');

      let nextRoomId = presetRoomId;
      if (!nextRoomId) {
        try {
          for (let attempt = 0; attempt < 5; attempt += 1) {
            const candidate = generateCode();
            const existing = await getDoc(doc(db, 'rooms', candidate));
            if (!existing.exists()) {
              nextRoomId = candidate;
              break;
            }
          }
        } catch (error) {
          throw friendlyRoomError(error, 'Could not create the room. Try again.');
        }
        if (!nextRoomId) throw new Error('Could not find a free room code. Try again.');
      }

      let passwordHash = null;
      if (password) {
        try {
          passwordHash = await hashPassword(password);
        } catch {
          throw new Error('Could not secure that room password. Try again.');
        }
      }

      const nowIso = new Date().toISOString();
      const roomData = {
        room_id: nextRoomId,
        room_name: trimmedName,
        language,
        content: '',
        is_active: true,
        created_date: nowIso,
        created_by: userId,
        isPrivate: Boolean(isPrivate),
        password: null,
        password_hash: passwordHash,
      };

      try {
        await withRetry(() => setDoc(doc(db, 'rooms', nextRoomId), roomData), 2, 600);
      } catch (error) {
        throw friendlyRoomError(error, 'Could not create the room. Try again.');
      }

      try {
        await setDoc(doc(db, 'rooms', nextRoomId, 'members', userId), {
          email: userId,
          role: 'owner',
          joined_at: nowIso,
        });
      } catch (error) {
        console.warn('Could not add the owner to the member list', error);
      }

      enterRoom(roomData);
      return roomData;
    },
    [enterRoom, userId],
  );

  const handleJoinByCode = useCallback(
    async (rawCode, password = '') => {
      const codeValue = normalizeCode(rawCode);
      if (!isCompleteCode(codeValue)) throw new Error('Enter the six-character room code.');

      let snapshot;
      try {
        snapshot = await getDoc(doc(db, 'rooms', codeValue));
      } catch (error) {
        throw friendlyRoomError(error, 'Could not look up that room code. Check your connection and try again.');
      }
      if (!snapshot.exists()) {
        throw new Error(`No room uses the code ${codeValue}. Check the code and try again.`);
      }

      const room = { ...(snapshot.data() || {}), room_id: codeValue };
      await joinRoom(room, password);
    },
    [joinRoom],
  );

  const enterListedRoom = useCallback(
    async (listedRoomId) => {
      try {
        const snapshot = await getDoc(doc(db, 'rooms', listedRoomId));
        if (!snapshot.exists()) {
          setRooms((prev) => prev.filter((item) => item.room_id !== listedRoomId));
          showNotice('That room no longer exists.', 'info');
          return;
        }
        const room = { ...(snapshot.data() || {}), room_id: listedRoomId };
        if (room.is_active === false) {
          setRooms((prev) => prev.filter((item) => item.room_id !== listedRoomId));
          showNotice(`Room ${listedRoomId} has ended.`, 'info');
          return;
        }
        await joinRoom(room, '');
      } catch (error) {
        showNotice(error?.message || 'Could not join that room. Try again.', 'error');
      }
    },
    [joinRoom, showNotice],
  );

  const loadRooms = useCallback(async () => {
    if (!userId) return;
    const requestId = roomsRequestRef.current + 1;
    roomsRequestRef.current = requestId;
    setRoomsLoading(true);
    setRoomsError('');

    try {
      const userRooms = await withRetry(async () => {
        const snapshot = await getDocs(
          query(collection(db, 'rooms'), where('is_active', '==', true)),
        );
        const entries = [];
        snapshot.forEach((roomDoc) => {
          const data = roomDoc.data() || {};
          const room = { ...data, room_id: roomDoc.id };
          if (data.created_by === userId) {
            entries.push({ room, memberRef: null });
          } else {
            entries.push({ room, memberRef: doc(db, 'rooms', roomDoc.id, 'members', userId) });
          }
        });

        const checks = await Promise.all(
          entries.map(async (entry) => {
            if (!entry.memberRef) return entry.room;
            const memberSnap = await getDoc(entry.memberRef);
            return memberSnap.exists() ? entry.room : null;
          }),
        );
        return checks.filter(Boolean);
      }, 3, 700);

      if (roomsRequestRef.current !== requestId) return;
      setRooms(sortRoomsNewestFirst(userRooms));
    } catch (error) {
      console.warn('Could not load rooms', error);
      if (roomsRequestRef.current === requestId) {
        setRoomsError('Could not load your rooms right now. Check your connection and try again.');
      }
    } finally {
      if (roomsRequestRef.current === requestId) setRoomsLoading(false);
    }
  }, [userId]);
  loadRoomsRef.current = loadRooms;

  const leaveRoom = useCallback(
    async () => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId || !userId) return;

      leavingRef.current = true;
      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      pendingCursorRef.current = null;
      try {
        if (flushCodeRef.current) {
          try {
            await flushCodeRef.current();
          } catch (error) {
            console.warn('Could not flush code before leaving', error);
          }
        }
        if (pendingWriteRef.current && roomIdRef.current === targetRoomId) {
          try {
            await updateDoc(doc(db, 'rooms', targetRoomId), { content: codeRef.current });
            pendingWriteRef.current = false;
          } catch (error) {
            console.warn('Could not flush code before leaving', error);
          }
        }
        try {
          await deleteDoc(doc(db, 'rooms', targetRoomId, 'members', userId));
        } catch (error) {
          console.warn('Could not remove membership on leave', error);
        }
        try {
          await deleteDoc(doc(db, 'rooms', targetRoomId, 'cursors', userId));
        } catch (error) {
          console.warn('Could not remove cursor on leave', error);
        }
      } finally {
        exitRoom();
        leavingRef.current = false;
      }
    },
    [exitRoom, userId],
  );

  const deleteRoom = useCallback(
    async () => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId) throw new Error('You are not in a room right now.');
      if (currentRoomRef.current?.created_by !== userId) {
        throw new Error('Only the room owner can end this room.');
      }

      try {
        await updateDoc(doc(db, 'rooms', targetRoomId), { is_active: false });
      } catch (error) {
        throw friendlyRoomError(error, 'Could not end the room. Try again.');
      }

      if (leavingRef.current) return;
      exitRoom({ notice: 'Room ended.', tone: 'success' });
    },
    [exitRoom, userId],
  );

  const updateRoomSettings = useCallback(
    async ({ isPrivate, password }) => {
      const targetRoomId = roomIdRef.current;
      const room = currentRoomRef.current;
      if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
      if (room.created_by !== userId) throw new Error('Only the room owner can change room settings.');

      const updates = { isPrivate: Boolean(isPrivate) };
      if (password) {
        try {
          updates.password_hash = await hashPassword(password);
          updates.password = null;
        } catch {
          throw new Error('Could not secure that room password. Try again.');
        }
      } else if (room.password && !room.password_hash) {
        try {
          updates.password_hash = await hashPassword(room.password);
          updates.password = null;
        } catch {
          throw new Error('Could not secure the existing room password. Try again.');
        }
      } else if (room.password) {
        updates.password = null;
      }

      try {
        await updateDoc(doc(db, 'rooms', targetRoomId), updates);
      } catch (error) {
        throw friendlyRoomError(error, 'Could not save room settings. Try again.');
      }
    },
    [userId],
  );

  const addMember = useCallback(
    async (rawEmail) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId) throw new Error('You are not in a room right now.');
      if (currentRoomRef.current?.created_by !== userId) {
        throw new Error('Only the room owner can add members.');
      }
      const email = String(rawEmail || '').trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) throw new Error('Enter a valid email address.');
      if (email === userId) throw new Error('You are already in this room as the owner.');
      if (membersRef.current.some((member) => (member.email || member.id || '').toLowerCase() === email)) {
        throw new Error(`${email} is already a member.`);
      }

      try {
        await setDoc(doc(db, 'rooms', targetRoomId, 'members', email), {
          email,
          role: 'member',
          joined_at: new Date().toISOString(),
        });
      } catch (error) {
        if (error?.code === 'permission-denied') {
          throw new Error('Could not add that member right now. Ask them to join with the room code instead.');
        }
        throw friendlyRoomError(error, 'Could not add that member right now. Ask them to join with the room code instead.');
      }
    },
    [userId],
  );

  const removeMember = useCallback(
    async (rawEmail) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId) throw new Error('You are not in a room right now.');
      if (currentRoomRef.current?.created_by !== userId) {
        throw new Error('Only the room owner can remove members.');
      }
      const email = String(rawEmail || '').trim().toLowerCase();
      if (!email) throw new Error('That member is not valid.');
      if (email === userId) throw new Error('You cannot remove yourself from the room.');
      if (email === (currentRoomRef.current?.created_by || '').toLowerCase()) {
        throw new Error('The room owner cannot be removed.');
      }

      const member = membersRef.current.find(
        (entry) =>
          (entry.email || entry.id || '').toLowerCase() === email ||
          (entry.id || '').toLowerCase() === email,
      );
      const docId = member?.id || email;

      try {
        await deleteDoc(doc(db, 'rooms', targetRoomId, 'members', docId));
      } catch (error) {
        throw friendlyRoomError(error, 'Could not remove that member. Try again.');
      }
    },
    [userId],
  );

  const saveVersionManual = useCallback(
    async () => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId || currentRoomRef.current?.created_by !== userId) {
        throw new Error('Only the room owner can save versions.');
      }
      try {
        await writeVersionSnapshot(targetRoomId, codeRef.current, userId);
      } catch (error) {
        throw friendlyRoomError(error, 'Could not save a version right now. Try again.');
      }
    },
    [userId],
  );

  const restoreVersion = useCallback(
    async (version) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId || currentRoomRef.current?.created_by !== userId) {
        throw new Error('Only the room owner can restore versions.');
      }
      const content = typeof version?.content === 'string' ? version.content : '';
      const previousCode = codeRef.current;
      const previousPending = pendingWriteRef.current;

      clearSyncTimers();
      editSeqRef.current += 1;
      const restoreSeq = editSeqRef.current;
      pendingWriteRef.current = true;
      writingRef.current = true;
      codeRef.current = content;
      setCode(content);
      setSyncState('saving');

      try {
        await updateDoc(doc(db, 'rooms', targetRoomId), { content });
        if (roomIdRef.current !== targetRoomId) return;
        lastSyncedSeqRef.current = restoreSeq;
        if (editSeqRef.current === restoreSeq) {
          pendingWriteRef.current = false;
          setSyncState('saved');
        } else {
          pendingWriteRef.current = true;
          setSyncState('saving');
          scheduleSyncRef.current?.(SYNC_DEBOUNCE_MS);
        }
        setShowVersionHistory(false);
      } catch (error) {
        if (roomIdRef.current === targetRoomId) {
          if (editSeqRef.current === restoreSeq) {
            editSeqRef.current += 1;
            codeRef.current = previousCode;
            setCode(previousCode);
            pendingWriteRef.current = previousPending;
            if (previousPending) {
              setSyncState('error');
              clearTimeout(retryTimerRef.current);
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                if (flushCodeRef.current) flushCodeRef.current();
              }, SYNC_RETRY_MS);
            } else {
              setSyncState('saved');
            }
          } else {
            pendingWriteRef.current = true;
            setSyncState('saving');
            scheduleSyncRef.current?.(SYNC_DEBOUNCE_MS);
          }
        }
        throw friendlyRoomError(error, 'Could not restore that version. Try again.');
      } finally {
        if (roomIdRef.current === targetRoomId) writingRef.current = false;
      }
    },
    [userId],
  );

  const executeCode = useCallback(
    async () => {
      const room = currentRoomRef.current;
      const targetRoomId = roomIdRef.current;
      if (!room || !targetRoomId || runAbortRef.current) return;

      const languageInfo = getCodeLabLanguage(room.language);
      if (!languageInfo?.version) {
        setExecution({ output: '', error: 'Running is not available for this language.' });
        return;
      }

      const controller = new AbortController();
      runAbortRef.current = controller;
      setIsExecuting(true);
      setExecution({ output: '', error: '' });
      const timeoutId = setTimeout(() => controller.abort(), EXECUTION_TIMEOUT_MS);

      try {
        const response = await fetch(CODE_RUNNER_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: languageInfo.value,
            version: languageInfo.version,
            code: codeRef.current,
            input: '',
          }),
          signal: controller.signal,
        });

        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (!response.ok) {
          let message;
          if (response.status === 429) {
            message = 'The code runner is busy right now. Wait a moment and try again.';
          } else if (response.status >= 500) {
            message = 'The code runner is having trouble right now. Try again in a moment.';
          } else {
            message = `The code runner could not run this code (HTTP ${response.status}).`;
          }
          const details = typeof payload?.details === 'string' ? payload.details.trim() : '';
          if (details) message += `\n${details.slice(0, 400)}`;
          throw new Error(message);
        }

        const stdout = typeof payload?.stdout === 'string' ? payload.stdout : '';
        const stderr = typeof payload?.stderr === 'string' ? payload.stderr : '';
        const output =
          [stdout, stderr].filter((part) => part.trim().length > 0).join('\n') || 'No output';
        if (roomIdRef.current !== targetRoomId) return;

        setExecution({ output, error: '' });

        try {
          await addDoc(collection(db, 'rooms', targetRoomId, 'execution_results'), {
            output,
            executed_by: userId,
            timestamp: Date.now(),
          });
        } catch (error) {
          console.warn('Could not save run result', error);
        }
      } catch (error) {
        if (roomIdRef.current !== targetRoomId) return;
        if (error?.name === 'AbortError') {
          setExecution({
            output: '',
            error: `The code runner took longer than ${EXECUTION_TIMEOUT_MS / 1000} seconds to respond. Try again.`,
          });
        } else if (
          error instanceof TypeError ||
          /failed to fetch|networkerror|load failed/i.test(error?.message || '')
        ) {
          setExecution({
            output: '',
            error: 'Could not reach the code runner. Check your connection and try again.',
          });
        } else {
          setExecution({ output: '', error: error?.message || 'Could not run that code. Try again.' });
        }
      } finally {
        clearTimeout(timeoutId);
        if (runAbortRef.current === controller) runAbortRef.current = null;
        if (roomIdRef.current === targetRoomId) setIsExecuting(false);
      }
    },
    [userId],
  );

  const handleSendMessage = useCallback(
    async (text) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId) throw new Error('You are not in a room right now.');
      try {
        await addDoc(collection(db, 'rooms', targetRoomId, 'messages'), {
          content: text,
          sender: userId,
          displayName: displayName || userId,
          timestamp: Date.now(),
        });
      } catch (error) {
        throw friendlyRoomError(error, 'Could not send that message. Try again.');
      }
    },
    [displayName, userId],
  );

  const handleCursorChange = useCallback(
    (position) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId || !position) return;
      pendingCursorRef.current = {
        roomId: targetRoomId,
        position,
        displayName: displayName || userId,
      };
      if (cursorTimerRef.current) return;
      cursorTimerRef.current = setTimeout(() => {
        cursorTimerRef.current = null;
        const pending = pendingCursorRef.current;
        pendingCursorRef.current = null;
        if (!pending || roomIdRef.current !== pending.roomId) return;
        setDoc(doc(db, 'rooms', pending.roomId, 'cursors', userId), {
          position: pending.position,
          displayName: pending.displayName,
          lastUpdated: Date.now(),
        }).catch((error) => console.warn('Could not update cursor', error));
      }, CURSOR_WRITE_DELAY_MS);
    },
    [displayName, userId],
  );

  const copyText = useCallback(
    async (text, key) => {
      try {
        await copyToClipboard(text);
        setCopied(key);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = null;
          setCopied('');
        }, 2000);
      } catch {
        showNotice('Could not copy to the clipboard. Copy it manually instead.', 'error');
      }
    },
    [showNotice],
  );

  const handleCopyCode = useCallback(
    (targetRoomId) => copyText(targetRoomId, `code:${targetRoomId}`),
    [copyText],
  );

  const handleCopyLink = useCallback(
    (targetRoomId) => {
      const url = `${window.location.origin}/codelab?room=${targetRoomId}`;
      return copyText(url, `link:${targetRoomId}`);
    },
    [copyText],
  );

  const handleCodeChange = useCallback(
    (nextValue) => {
      if (!roomIdRef.current) return;
      if (byteLength(nextValue) > MAX_CODE_BYTES) {
        showNotice('This room is limited to about 900 KB of code.', 'error');
        return;
      }
      editSeqRef.current += 1;
      codeRef.current = nextValue;
      setCode(nextValue);
      pendingWriteRef.current = true;
      setSyncState('saving');
      scheduleSyncRef.current?.(SYNC_DEBOUNCE_MS);
    },
    [showNotice],
  );

  const clearExecution = useCallback(() => setExecution({ output: '', error: '' }), []);
  const closeMembers = useCallback(() => setShowManageMembers(false), []);
  const closeRoomSettings = useCallback(() => setShowRoomSettings(false), []);
  const closeVersionHistory = useCallback(() => setShowVersionHistory(false), []);

  // Load the user's rooms when the lobby opens or the account changes.
  useEffect(() => {
    if (!userId) return;
    loadRooms();
  }, [loadRooms, userId]);

  // Handle /codelab?room=CODE links: create missing rooms, join open rooms,
  // or open a prefilled join form when a password or invitation is needed.
  useEffect(() => {
    if (!userId) return undefined;
    const search = location.search;
    const params = new URLSearchParams(search);
    if (!params.has('room')) {
      urlSearchDoneRef.current = '';
      return undefined;
    }
    if (urlSearchDoneRef.current === search) return undefined;

    let cancelled = false;
    urlSearchDoneRef.current = search;
    const rawRoom = params.get('room') || '';
    const cleanUrl = () => navigate('/codelab', { replace: true });

    const run = async () => {
      if (roomIdRef.current) {
        cleanUrl();
        return;
      }

      const codeValue = normalizeCode(rawRoom);
      if (!isCompleteCode(codeValue)) {
        showNotice('That room code is not valid. Room codes have six letters or numbers.', 'error');
        cleanUrl();
        return;
      }

      let snapshot;
      try {
        snapshot = await getDoc(doc(db, 'rooms', codeValue));
      } catch (error) {
        if (cancelled) return;
        console.warn('Could not look up room from link', error);
        showNotice('Could not check that room link right now. Check your connection and try again.', 'error');
        cleanUrl();
        return;
      }
      if (cancelled || roomIdRef.current) return;

      if (!snapshot.exists()) {
        try {
          await createRoom({
            name: `Room ${codeValue}`,
            language: DEFAULT_CODELAB_LANGUAGE,
            isPrivate: false,
            password: '',
            roomId: codeValue,
          });
        } catch (error) {
          if (cancelled) return;
          showNotice(error?.message || 'Could not create that room right now. Try again.', 'error');
          cleanUrl();
        }
        return;
      }

      const room = { ...(snapshot.data() || {}), room_id: codeValue };
      if (room.is_active === false) {
        showNotice(`Room ${codeValue} has ended.`, 'info');
        cleanUrl();
        return;
      }

      const roomOwner = room.created_by === userId;
      const needsAccessCheck = !roomOwner && (isRoomPrivate(room) || isPasswordProtected(room));
      let isMember = roomOwner;
      if (needsAccessCheck) {
        try {
          const memberSnap = await getDoc(doc(db, 'rooms', codeValue, 'members', userId));
          isMember = memberSnap.exists();
        } catch (error) {
          console.warn('Could not check room membership from link', error);
        }
      }
      if (cancelled || roomIdRef.current) return;

      if (needsAccessCheck && !isMember) {
        let hint;
        if (isRoomPrivate(room)) {
          hint = isPasswordProtected(room)
            ? 'This room is private. Enter its password, or ask the owner to add you as a member.'
            : 'This room is private. Ask the owner to add you as a member before joining.';
        } else {
          hint = 'This room needs a password to join.';
        }
        joinNonceRef.current += 1;
        setJoinPrefill({ code: codeValue, nonce: joinNonceRef.current, hint });
        cleanUrl();
        return;
      }

      try {
        await joinRoom(room, '');
      } catch (error) {
        if (cancelled) return;
        showNotice(error?.message || 'Could not join that room. Try again.', 'error');
        cleanUrl();
      }
    };

    run();

    return () => {
      cancelled = true;
      if (urlSearchDoneRef.current === search) urlSearchDoneRef.current = '';
    };
  }, [createRoom, joinRoom, location.search, navigate, showNotice, userId]);

  // Live room data, chat, members, cursors and version history for the open room.
  useEffect(() => {
    if (!roomId) return undefined;
    let cancelled = false;

    const unsubscribeRoom = onSnapshot(
      doc(db, 'rooms', roomId),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        if (!snapshot.exists()) {
          exitRoom({ notice: 'That room no longer exists.', tone: 'info' });
          return;
        }
        const data = snapshot.data() || {};
        if (data.is_active === false) {
          if (data.created_by === userId) exitRoom();
          else exitRoom({ notice: `Room ${roomId} has ended.`, tone: 'info' });
          return;
        }

        setCurrentRoom((prev) =>
          prev && prev.room_id === roomId ? { ...prev, ...data, room_id: roomId } : prev,
        );

        if (!pendingWriteRef.current) {
          const remoteCode = typeof data.content === 'string' ? data.content : '';
          if (remoteCode !== codeRef.current) {
            codeRef.current = remoteCode;
            setCode(remoteCode);
          }
          if (!writingRef.current) setSyncState('saved');
        }
      },
      (error) => {
        console.warn('Room listener failed', error);
        if (!cancelled && roomIdRef.current === roomId) {
          showNotice('Live updates for this room were interrupted. Rejoin the room to continue.', 'error');
        }
      },
    );

    const unsubscribeMembers = onSnapshot(
      collection(db, 'rooms', roomId, 'members'),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        const list = snapshot.docs
          .map((memberDoc) => {
            const data = memberDoc.data() || {};
            return {
              id: memberDoc.id,
              email: data.email || memberDoc.id,
              role: data.role || 'member',
              joined_at: data.joined_at || '',
            };
          })
          .sort((a, b) => a.email.localeCompare(b.email));
        setMembers(list);

        const isRoomOwner = currentRoomRef.current?.created_by === userId;
        const hasSelf = list.some((member) => member.email === userId || member.id === userId);
        if (!hasSelf && !isRoomOwner && !leavingRef.current) {
          exitRoom({ notice: 'You were removed from that room.', tone: 'info' });
        }
      },
      (error) => console.warn('Members listener failed', error),
    );

    const unsubscribeChat = onSnapshot(
      collection(db, 'rooms', roomId, 'messages'),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        const list = snapshot.docs.map((messageDoc) => ({
          id: messageDoc.id,
          ...(messageDoc.data() || {}),
        }));
        list.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
        setChatMessages(list);
      },
      (error) => console.warn('Chat listener failed', error),
    );

    const unsubscribeCursors = onSnapshot(
      collection(db, 'rooms', roomId, 'cursors'),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        const now = Date.now();
        const next = {};
        snapshot.forEach((cursorDoc) => {
          if (cursorDoc.id === userId) return;
          const data = cursorDoc.data() || {};
          if (typeof data.lastUpdated === 'number' && now - data.lastUpdated > CURSOR_STALE_MS) return;
          if (!data.position) return;
          next[cursorDoc.id] = data;
        });
        setCursors(next);
      },
      (error) => console.warn('Cursor listener failed', error),
    );

    const cursorPruneInterval = setInterval(() => {
      const now = Date.now();
      setCursors((prev) => {
        let changed = false;
        const next = {};
        Object.entries(prev).forEach(([email, cursor]) => {
          if (typeof cursor.lastUpdated === 'number' && now - cursor.lastUpdated > CURSOR_STALE_MS) {
            changed = true;
          } else {
            next[email] = cursor;
          }
        });
        return changed ? next : prev;
      });
    }, 60_000);

    const unsubscribeVersions = onSnapshot(
      collection(db, 'rooms', roomId, 'version_history'),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        const list = snapshot.docs.map((versionDoc) => ({
          id: versionDoc.id,
          ...(versionDoc.data() || {}),
        }));
        list.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
        setVersionHistory(list);
      },
      (error) => console.warn('Version history listener failed', error),
    );

    return () => {
      cancelled = true;
      clearInterval(cursorPruneInterval);
      unsubscribeRoom();
      unsubscribeMembers();
      unsubscribeChat();
      unsubscribeCursors();
      unsubscribeVersions();
    };
  }, [exitRoom, roomId, showNotice, userId]);

  // Owners get an automatic snapshot every five minutes while the code is non-empty.
  useEffect(() => {
    if (!roomId || !isOwner) return undefined;
    const interval = setInterval(() => {
      const content = codeRef.current;
      if (!content.trim()) return;
      writeVersionSnapshot(roomId, content, userId).catch((error) =>
        console.warn('Auto version save failed', error),
      );
    }, AUTO_VERSION_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isOwner, roomId, userId]);

  // Flush pending edits and release timers when the page unmounts.
  useEffect(() => {
    return () => {
      const openRoomId = roomIdRef.current;
      if (pendingWriteRef.current && openRoomId) {
        updateDoc(doc(db, 'rooms', openRoomId), { content: codeRef.current }).catch((error) =>
          console.warn('Could not flush room code on exit', error),
        );
      }
      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      const pendingCursor = pendingCursorRef.current;
      if (pendingCursor && openRoomId && userId && pendingCursor.roomId === openRoomId) {
        setDoc(doc(db, 'rooms', openRoomId, 'cursors', userId), {
          position: pendingCursor.position,
          displayName: pendingCursor.displayName,
          lastUpdated: Date.now(),
        }).catch(() => {});
      }
      pendingCursorRef.current = null;
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
      if (runAbortRef.current) {
        runAbortRef.current.abort();
        runAbortRef.current = null;
      }
      if (openRoomId && userId) {
        deleteDoc(doc(db, 'rooms', openRoomId, 'cursors', userId)).catch(() => {});
      }
    };
  }, [userId]);

  if (!userId) return null;

  const canRun = canRunCodeLabLanguage(currentRoom?.language);

  return (
    <div
      className={cn(
        'mx-auto w-full px-4 sm:px-6',
        currentRoom ? 'max-w-7xl py-6 sm:py-8' : 'max-w-5xl py-8 sm:py-12',
      )}
    >
      <NoticeBanner notice={notice} onDismiss={dismissNotice} />

      {currentRoom ? (
        <>
          <Header
            room={currentRoom}
            isOwner={isOwner}
            copied={copied}
            onCopyCode={() => handleCopyCode(currentRoom.room_id)}
            onCopyLink={() => handleCopyLink(currentRoom.room_id)}
            onLeave={leaveRoom}
            showChat={showChat}
            onToggleChat={() => setShowChat((value) => !value)}
            onOpenHistory={() => setShowVersionHistory(true)}
            onOpenMembers={() => setShowManageMembers(true)}
            onOpenSettings={() => setShowRoomSettings(true)}
          />

          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              <CodeEditor
                code={code}
                onChange={handleCodeChange}
                onCursorChange={handleCursorChange}
                onRun={executeCode}
                isRunning={isExecuting}
                canRun={canRun}
                remoteCursors={cursors}
                syncState={syncState}
                execution={execution}
                onClearOutput={clearExecution}
              />
            </div>

            <aside className="flex min-w-0 flex-col gap-4">
              <AudioChat
                roomId={currentRoom.room_id}
                userId={userId}
                displayName={displayName}
                isAdmin={isOwner}
              />
              {showChat && (
                <Chat messages={chatMessages} currentEmail={userId} onSend={handleSendMessage} />
              )}
            </aside>
          </div>

          {showManageMembers && (
            <ManageMembersModal
              open
              onClose={closeMembers}
              members={members}
              currentEmail={userId}
              isOwner={isOwner}
              onAddMember={addMember}
              onRemoveMember={removeMember}
            />
          )}

          {showRoomSettings && isOwner && (
            <RoomSettingsModal
              open
              onClose={closeRoomSettings}
              room={currentRoom}
              onSave={updateRoomSettings}
              onDelete={deleteRoom}
            />
          )}

          {showVersionHistory && (
            <VersionHistoryModal
              open
              onClose={closeVersionHistory}
              versions={versionHistory}
              isOwner={isOwner}
              onSaveVersion={saveVersionManual}
              onRestore={restoreVersion}
            />
          )}
        </>
      ) : (
        <>
          <header className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-accent">CodeLab</p>
            <h1 className="mt-3 text-balance text-[34px] font-semibold leading-[1.06] tracking-tight text-text sm:text-5xl">
              Write code{' '}
              <span className="font-display text-[1.08em] font-normal italic">together</span>, live.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-muted">
              Shared rooms with live editing, chat, audio, and built-in code runs.
            </p>
          </header>

          <div className="mt-8 grid items-start gap-5 lg:grid-cols-2">
            <CreateRoomForm onCreate={createRoom} />
            <JoinRoomForm
              key={joinPrefill?.nonce ?? 'join'}
              initialCode={joinPrefill?.code || ''}
              hint={joinPrefill?.hint || ''}
              onJoin={handleJoinByCode}
            />
          </div>

          <div className="mt-8">
            <ActiveRooms
              rooms={rooms}
              loading={roomsLoading}
              error={roomsError}
              onRetry={loadRooms}
              onJoin={enterListedRoom}
              onCopyCode={handleCopyCode}
              onCopyLink={handleCopyLink}
              copied={copied}
              currentEmail={userId}
            />
          </div>
        </>
      )}
    </div>
  );
}
