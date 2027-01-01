import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Code2, DoorOpen, Info, Loader2, Pencil, Plus, X } from 'lucide-react';
import { db } from '../firebase';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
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
  cleanGuestName,
  getBannedUsers,
  getCodeLabFilename,
  getCodeLabLanguage,
  getCodeLabLanguageLabel,
  getDefaultGuestName,
  getRoomCreatedAt,
  isRoomBanned,
  isRoomOwner,
  isRoomPrivate,
  readGuestName,
  sanitizeDisplayName,
  writeGuestName,
} from '../lib/codelab';
import { toDate } from '../lib/dates';
import { getUserDisplayName } from '../lib/user';
import { cn } from '../lib/utils';
import { playSound, readSoundEnabled, unlockSounds, writeSoundEnabled } from '../lib/sounds';
import { useRoomAudio } from '../hooks/useRoomAudio';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import Header from './lab/Header';
import CodeEditor from './lab/CodeEditor';
import RoomSidebar from './lab/RoomSidebar';
import NameEditor from './lab/NameEditor';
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
const OPEN_ROOMS_LIMIT = 12;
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

function codedError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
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

async function writeVersionSnapshot(roomId, content, savedBy, savedByName) {
  await addDoc(collection(db, 'rooms', roomId, 'version_history'), {
    content,
    saved_by: savedBy,
    saved_by_name: savedByName,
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

function OpeningRoom({ code, onCancel }) {
  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center py-12 text-center">
      <div role="status" aria-live="polite" className="flex flex-col items-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-accent/25 bg-accent-soft text-accent">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-[18px] font-semibold tracking-tight text-text">
          {code ? `Opening room ${code}` : 'Opening room'}
        </h1>
        <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
          Connecting you to the room and loading its code. The editor opens as soon as it is ready.
        </p>
      </div>
      {onCancel && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}

export default function CodeLab() {
  const { user, isGuest, isFullAccount, isLocalGuest } = useAuth();
  const uid = user?.uid || '';
  const canUseFirestore = Boolean(user) && !isLocalGuest;
  const navigate = useNavigate();
  const location = useLocation();

  const [guestName, setGuestName] = useState('');
  const [myRooms, setMyRooms] = useState([]);
  const [openRooms, setOpenRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState('');
  const [currentRoom, setCurrentRoom] = useState(null);
  const [code, setCode] = useState('');
  const [syncState, setSyncState] = useState('saved');
  const [execution, setExecution] = useState({ output: '', error: '' });
  const [isExecuting, setIsExecuting] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [cursors, setCursors] = useState({});
  const [versionHistory, setVersionHistory] = useState([]);
  const [sidebarTab, setSidebarTab] = useState('chat');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editorFullscreen, setEditorFullscreen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => readSoundEnabled());
  const [editingName, setEditingName] = useState(false);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [joinPrefill, setJoinPrefill] = useState(null);
  const [lobbyTab, setLobbyTab] = useState('join');
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState(null);
  const [urlResolving, setUrlResolving] = useState(() => {
    if (!canUseFirestore || !uid) return false;
    return new URLSearchParams(location.search).has('room');
  });

  const currentRoomRef = useRef(null);
  const participantsRef = useRef([]);
  const userRef = useRef(null);
  const displayNameRef = useRef('');
  const loadRoomsRef = useRef(null);
  const sidebarRef = useRef(null);
  const sidebarOpenRef = useRef(true);
  const chatButtonRef = useRef(null);
  const sidebarTabRef = useRef('chat');
  const soundEnabledRef = useRef(soundEnabled);
  const participantBaselineRef = useRef(null);
  const messageBaselineRef = useRef(null);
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
  const cancelUrlResolveRef = useRef(null);
  const roomsRequestRef = useRef(0);
  const joinNonceRef = useRef(0);
  const joinTabRef = useRef(null);
  const hostTabRef = useRef(null);

  const accountName = isFullAccount ? getUserDisplayName(user) : '';
  const displayName = isFullAccount
    ? accountName
    : guestName || (uid ? getDefaultGuestName(uid) : '');

  currentRoomRef.current = currentRoom;
  participantsRef.current = participants;
  userRef.current = user;
  displayNameRef.current = displayName;
  sidebarOpenRef.current = sidebarOpen;
  sidebarTabRef.current = sidebarTab;
  soundEnabledRef.current = soundEnabled;

  const roomId = currentRoom?.room_id || '';
  const isOwner = isRoomOwner(currentRoom, user);
  const audio = useRoomAudio({
    roomId,
    userId: canUseFirestore ? uid : '',
    displayName,
  });
  const audioError = audio.error;
  const clearAudioError = audio.clearError;

  useEffect(() => {
    if (!uid || !isGuest) {
      setGuestName('');
      return;
    }
    setGuestName(readGuestName(uid) || getDefaultGuestName(uid));
  }, [isGuest, uid]);

  // A prefilled password room should always open on the Join tab.
  useEffect(() => {
    if (joinPrefill) setLobbyTab('join');
  }, [joinPrefill]);

  const handleLobbyTabKeyDown = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 'join'
        : event.key === 'End'
          ? 'host'
          : lobbyTab === 'join'
            ? 'host'
            : 'join';
    setLobbyTab(next);
    (next === 'join' ? joinTabRef : hostTabRef).current?.focus();
  };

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

  // Surface microphone or audio errors through the shared notice banner.
  useEffect(() => {
    if (!audioError) return;
    showNotice(audioError, 'error');
    clearAudioError();
  }, [audioError, clearAudioError, showNotice]);

  const toggleSound = useCallback(() => {
    const next = !soundEnabledRef.current;
    soundEnabledRef.current = next;
    writeSoundEnabled(next);
    if (next) unlockSounds();
    setSoundEnabled(next);
  }, []);

  const selectSidebarTab = useCallback((tab) => {
    setSidebarTab(tab);
    sidebarTabRef.current = tab;
    if (tab === 'chat') setUnreadCount(0);
  }, []);

  const closeSidebar = useCallback(() => {
    sidebarOpenRef.current = false;
    setSidebarOpen(false);
    chatButtonRef.current?.focus({ preventScroll: true });
  }, []);

  const openSidebarTab = useCallback(
    (tab) => {
      const wasOpen = sidebarOpenRef.current;
      sidebarOpenRef.current = true;
      setSidebarOpen(true);
      selectSidebarTab(tab);
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 1023px)').matches
      ) {
        const scrollToSidebar = () => {
          sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        if (wasOpen) {
          scrollToSidebar();
        } else {
          window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToSidebar));
        }
      }
    },
    [selectSidebarTab],
  );

  const toggleEditorFullscreen = useCallback(() => {
    setEditorFullscreen((value) => !value);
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
      if (oldRoomId && uid) {
        deleteDoc(doc(db, 'rooms', oldRoomId, 'cursors', uid)).catch(() => {});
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
      setParticipants([]);
      setCursors({});
      setVersionHistory([]);
      setExecution({ output: '', error: '' });
      setIsExecuting(false);
      setSidebarTab('chat');
      sidebarTabRef.current = 'chat';
      sidebarOpenRef.current = true;
      setSidebarOpen(true);
      setEditorFullscreen(false);
      setUnreadCount(0);
      setEditingName(false);
      participantBaselineRef.current = null;
      messageBaselineRef.current = null;
      setShowRoomSettings(false);
      setShowVersionHistory(false);
      setJoinPrefill(null);

      navigate('/codelab', { replace: true });
      if (nextNotice) showNotice(nextNotice, tone);
      if (loadRoomsRef.current) loadRoomsRef.current();
    },
    [clearSyncTimers, navigate, showNotice, uid],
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
      setParticipants([]);
      setCursors({});
      setVersionHistory([]);
      setExecution({ output: '', error: '' });
      setIsExecuting(false);
      setSidebarTab('chat');
      sidebarTabRef.current = 'chat';
      sidebarOpenRef.current = true;
      setSidebarOpen(true);
      setEditorFullscreen(false);
      setUnreadCount(0);
      setEditingName(false);
      participantBaselineRef.current = null;
      messageBaselineRef.current = null;
      setShowRoomSettings(false);
      setShowVersionHistory(false);
      setJoinPrefill(null);

      navigate('/codelab', { replace: true });
    },
    [clearSyncTimers, navigate],
  );

  const joinRoom = useCallback(
    async (room, password = '') => {
      if (!canUseFirestore || !uid) {
        throw codedError(
          'room/offline',
          'Live rooms are unavailable in an on-device guest session. Sign in and try again.',
        );
      }
      const targetRoomId = room?.room_id;
      if (!targetRoomId) throw new Error('That room code is not valid.');
      if (room.is_active === false) throw new Error(`Room ${targetRoomId} has ended.`);
      if (isRoomBanned(room, uid)) {
        throw codedError('room/banned', 'You were removed from this room by the host.');
      }

      const owner = isRoomOwner(room, user);
      let participantSnap = null;
      if (!owner) {
        try {
          participantSnap = await getDoc(doc(db, 'rooms', targetRoomId, 'participants', uid));
        } catch (error) {
          throw friendlyRoomError(error, 'Could not check your access to that room. Try again.');
        }
      }
      const alreadyParticipant = Boolean(participantSnap?.exists());

      let legacyMember = false;
      if (!owner && !alreadyParticipant && user?.email) {
        try {
          const legacySnap = await getDoc(doc(db, 'rooms', targetRoomId, 'members', user.email));
          legacyMember = legacySnap.exists();
        } catch (error) {
          console.warn('Could not check legacy room membership', error);
        }
      }

      if (!alreadyParticipant && !legacyMember) {
        if (isPasswordProtected(room)) {
          if (!password) {
            throw codedError('room/password-required', 'That room needs a password to join.');
          }
          const valid = await verifyPassword(password, room);
          if (!valid) throw new Error('That room password is incorrect.');
        }
      }

      const participantName =
        sanitizeDisplayName(displayName) || getDefaultGuestName(uid) || 'Guest';
      const participantRef = doc(db, 'rooms', targetRoomId, 'participants', uid);

      try {
        if (alreadyParticipant) {
          const previousName = participantSnap?.data()?.displayName || '';
          if (previousName !== participantName) {
            await updateDoc(participantRef, { displayName: participantName });
          }
        } else {
          await setDoc(participantRef, {
            uid,
            displayName: participantName,
            email: user?.email || '',
            isGuest: Boolean(isGuest),
            role: owner ? 'owner' : 'participant',
            joined_at: new Date().toISOString(),
          });
        }
      } catch (error) {
        throw friendlyRoomError(error, 'Could not join that room right now. Try again.');
      }

      enterRoom({ ...room, room_id: targetRoomId });
    },
    [canUseFirestore, displayName, enterRoom, isGuest, uid, user],
  );

  const createRoom = useCallback(
    async ({
      name,
      language = DEFAULT_CODELAB_LANGUAGE,
      isPrivate = false,
      password = '',
      roomId: presetRoomId = '',
    }) => {
      if (!canUseFirestore || !uid) {
        throw new Error('Sign in to host a room from this browser.');
      }
      unlockSounds();
      const trimmedName = String(name || '').trim();
      if (!trimmedName) throw new Error('Give the room a name.');
      if (trimmedName.length > 80) throw new Error('Room names can be up to 80 characters.');
      if (!getCodeLabLanguage(language)) throw new Error('Pick a supported language.');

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
      const hostName = sanitizeDisplayName(displayName) || user?.email || 'Host';
      const roomData = {
        room_id: nextRoomId,
        room_name: trimmedName,
        language,
        content: '',
        is_active: true,
        created_date: nowIso,
        created_by: user?.email || '',
        owner_uid: uid,
        owner_name: hostName,
        mutedUsers: [],
        banned_uids: [],
        banned_users: [],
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
        await setDoc(doc(db, 'rooms', nextRoomId, 'participants', uid), {
          uid,
          displayName: hostName,
          email: user?.email || '',
          isGuest: Boolean(isGuest),
          role: 'owner',
          joined_at: nowIso,
        });
      } catch (error) {
        console.warn('Could not add the host to the participant list', error);
      }

      enterRoom(roomData);
      return roomData;
    },
    [canUseFirestore, displayName, enterRoom, isGuest, uid, user],
  );

  const handleJoinByCode = useCallback(
    async (rawCode, password = '') => {
      const codeValue = normalizeCode(rawCode);
      if (!isCompleteCode(codeValue)) throw new Error('Enter the six-character room code.');
      unlockSounds();

      let snapshot;
      try {
        snapshot = await getDoc(doc(db, 'rooms', codeValue));
      } catch (error) {
        throw friendlyRoomError(
          error,
          'Could not look up that room code. Check your connection and try again.',
        );
      }
      if (!snapshot.exists()) {
        throw new Error(`No room uses the code ${codeValue}. Check the code and try again.`);
      }

      const room = { ...(snapshot.data() || {}), room_id: codeValue };
      await joinRoom(room, password);
    },
    [joinRoom],
  );

  const prefillsJoinForm = useCallback((codeValue, hint) => {
    joinNonceRef.current += 1;
    setJoinPrefill({ code: codeValue, nonce: joinNonceRef.current, hint });
  }, []);

  const enterListedRoom = useCallback(
    async (listedRoomId) => {
      unlockSounds();
      const dropRoom = () => {
        setMyRooms((prev) => prev.filter((item) => item.room_id !== listedRoomId));
        setOpenRooms((prev) => prev.filter((item) => item.room_id !== listedRoomId));
      };
      try {
        const snapshot = await getDoc(doc(db, 'rooms', listedRoomId));
        if (!snapshot.exists()) {
          dropRoom();
          showNotice('That room no longer exists.', 'info');
          return;
        }
        const room = { ...(snapshot.data() || {}), room_id: listedRoomId };
        if (room.is_active === false) {
          dropRoom();
          showNotice(`Room ${listedRoomId} has ended.`, 'info');
          return;
        }
        if (isRoomBanned(room, uid)) {
          dropRoom();
          showNotice('You were removed from that room by the host.', 'info');
          return;
        }
        await joinRoom(room, '');
      } catch (error) {
        if (error?.code === 'room/password-required') {
          prefillsJoinForm(listedRoomId, 'This room needs a password. Enter it below to join.');
          showNotice('That room needs a password. Enter it on the Join a room tab.', 'info');
          return;
        }
        showNotice(error?.message || 'Could not join that room. Try again.', 'error');
      }
    },
    [joinRoom, prefillsJoinForm, showNotice, uid],
  );

  const loadRooms = useCallback(async () => {
    if (!canUseFirestore || !uid) return;
    const requestId = roomsRequestRef.current + 1;
    roomsRequestRef.current = requestId;
    setRoomsLoading(true);
    setRoomsError('');

    try {
      const result = await withRetry(async () => {
        const snapshot = await getDocs(
          query(collection(db, 'rooms'), where('is_active', '==', true)),
        );
        const rooms = [];
        snapshot.forEach((roomDoc) => {
          rooms.push({ ...(roomDoc.data() || {}), room_id: roomDoc.id });
        });

        const mine = [];
        const open = [];
        for (const room of rooms) {
          if (isRoomOwner(room, user)) {
            mine.push(room);
            continue;
          }
          let joined = false;
          try {
            const participantSnap = await getDoc(
              doc(db, 'rooms', room.room_id, 'participants', uid),
            );
            joined = participantSnap.exists();
          } catch (error) {
            if (error?.code !== 'permission-denied' && error?.code !== 'not-found') throw error;
          }
          if (joined) {
            mine.push(room);
          } else if (!isRoomBanned(room, uid) && !isRoomPrivate(room)) {
            open.push(room);
          }
        }
        return {
          mine: sortRoomsNewestFirst(mine),
          open: sortRoomsNewestFirst(open).slice(0, OPEN_ROOMS_LIMIT),
        };
      }, 3, 700);

      if (roomsRequestRef.current !== requestId) return;
      setMyRooms(result.mine);
      setOpenRooms(result.open);
    } catch (error) {
      console.warn('Could not load rooms', error);
      if (roomsRequestRef.current === requestId) {
        setRoomsError('Could not load rooms right now. Check your connection and try again.');
      }
    } finally {
      if (roomsRequestRef.current === requestId) setRoomsLoading(false);
    }
  }, [canUseFirestore, uid, user]);
  loadRoomsRef.current = loadRooms;

  const leaveRoom = useCallback(async () => {
    const targetRoomId = roomIdRef.current;
    if (!targetRoomId || !uid) return;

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

      // Audio signaling documents are only readable while still a participant,
      // so clear any pending ones before the participant entry is removed.
      try {
        const signalingRef = collection(db, 'rooms', targetRoomId, 'signaling');
        const [fromSnap, toSnap] = await Promise.all([
          getDocs(query(signalingRef, where('from', '==', uid))),
          getDocs(query(signalingRef, where('to', '==', uid))),
        ]);
        const stale = new Map();
        fromSnap.forEach((signalDoc) => stale.set(signalDoc.id, signalDoc.ref));
        toSnap.forEach((signalDoc) => stale.set(signalDoc.id, signalDoc.ref));
        await Promise.allSettled([...stale.values()].map((ref) => deleteDoc(ref)));
      } catch (error) {
        console.warn('Could not clean up audio signaling on leave', error);
      }

      // Detach room listeners and return to the lobby before the cleanup writes
      // finish so no listener reacts to our own removal.
      flushSync(() => exitRoom());
    } finally {
      try {
        await deleteDoc(doc(db, 'rooms', targetRoomId, 'participants', uid));
      } catch (error) {
        console.warn('Could not remove participation on leave', error);
      }
      try {
        await deleteDoc(doc(db, 'rooms', targetRoomId, 'presence', uid));
      } catch (error) {
        console.warn('Could not remove presence on leave', error);
      }
      try {
        await deleteDoc(doc(db, 'rooms', targetRoomId, 'cursors', uid));
      } catch (error) {
        console.warn('Could not remove cursor on leave', error);
      }
      if (loadRoomsRef.current) loadRoomsRef.current();
      leavingRef.current = false;
    }
  }, [exitRoom, uid]);

  const deleteRoom = useCallback(async () => {
    const targetRoomId = roomIdRef.current;
    if (!targetRoomId) throw new Error('You are not in a room right now.');
    if (!isRoomOwner(currentRoomRef.current, userRef.current)) {
      throw new Error('Only the room host can end this room.');
    }

    try {
      await updateDoc(doc(db, 'rooms', targetRoomId), { is_active: false });
    } catch (error) {
      throw friendlyRoomError(error, 'Could not end the room. Try again.');
    }

    if (leavingRef.current) return;
    exitRoom({ notice: 'Room ended.', tone: 'success' });
  }, [exitRoom]);

  const updateRoomSettings = useCallback(
    async ({ name, language, isPrivate, password, removePassword = false }) => {
      const targetRoomId = roomIdRef.current;
      const room = currentRoomRef.current;
      if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
      if (!isRoomOwner(room, userRef.current)) {
        throw new Error('Only the room host can change room settings.');
      }

      const trimmedName = String(name ?? '').trim();
      if (!trimmedName) throw new Error('Give the room a name.');
      if (trimmedName.length > 80) throw new Error('Room names can be up to 80 characters.');
      if (language && !getCodeLabLanguage(language)) throw new Error('Pick a supported language.');

      const updates = {
        room_name: trimmedName,
        language: language || room.language || DEFAULT_CODELAB_LANGUAGE,
        isPrivate: Boolean(isPrivate),
      };

      if (password) {
        try {
          updates.password_hash = await hashPassword(password);
          updates.password = null;
        } catch {
          throw new Error('Could not secure that room password. Try again.');
        }
      } else if (removePassword) {
        updates.password_hash = null;
        updates.password = null;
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
      showNotice('Room settings saved.', 'success');
    },
    [showNotice],
  );

  const toggleParticipantMuted = useCallback(
    async (targetUid) => {
      const targetRoomId = roomIdRef.current;
      const room = currentRoomRef.current;
      if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
      if (!isRoomOwner(room, userRef.current)) {
        throw new Error('Only the room host can mute people.');
      }
      if (!targetUid || targetUid === uid) throw new Error('You cannot mute yourself.');
      const target = participantsRef.current.find((person) => person.uid === targetUid);
      if (target?.role === 'owner') throw new Error('The host cannot be muted.');

      const muted = Array.isArray(room.mutedUsers) ? room.mutedUsers : [];
      const isMuted = muted.includes(targetUid);
      try {
        await updateDoc(doc(db, 'rooms', targetRoomId), {
          mutedUsers: isMuted ? arrayRemove(targetUid) : arrayUnion(targetUid),
        });
      } catch (error) {
        throw friendlyRoomError(error, 'Could not update that person. Try again.');
      }
    },
    [uid],
  );

  const muteAllParticipants = useCallback(async () => {
    const targetRoomId = roomIdRef.current;
    const room = currentRoomRef.current;
    if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
    if (!isRoomOwner(room, userRef.current)) {
      throw new Error('Only the room host can mute everyone.');
    }
    const targets = participantsRef.current
      .filter((person) => person?.uid && person.uid !== uid && person.role !== 'owner')
      .map((person) => person.uid);
    try {
      await updateDoc(doc(db, 'rooms', targetRoomId), { mutedUsers: targets });
    } catch (error) {
      throw friendlyRoomError(error, 'Could not mute everyone right now. Try again.');
    }
  }, [uid]);

  const unmuteAllParticipants = useCallback(async () => {
    const targetRoomId = roomIdRef.current;
    const room = currentRoomRef.current;
    if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
    if (!isRoomOwner(room, userRef.current)) {
      throw new Error('Only the room host can unmute everyone.');
    }
    try {
      await updateDoc(doc(db, 'rooms', targetRoomId), { mutedUsers: [] });
    } catch (error) {
      throw friendlyRoomError(error, 'Could not unmute everyone right now. Try again.');
    }
  }, []);

  const removeParticipant = useCallback(async (person) => {
    const targetRoomId = roomIdRef.current;
    const room = currentRoomRef.current;
    const targetUid = typeof person === 'string' ? person : person?.uid;
    if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
    if (!isRoomOwner(room, userRef.current)) {
      throw new Error('Only the room host can remove people.');
    }
    if (!targetUid) throw new Error('That person is not in this room.');
    if (targetUid === uid) throw new Error('You cannot remove yourself. Leave the room instead.');
    const target = participantsRef.current.find((entry) => entry.uid === targetUid);
    if (target?.role === 'owner') throw new Error('The host cannot be removed.');

    const targetName = sanitizeDisplayName(target?.displayName) || 'Guest';
    const roomRef = doc(db, 'rooms', targetRoomId);

    try {
      await updateDoc(roomRef, {
        banned_uids: arrayUnion(targetUid),
        banned_users: arrayUnion({
          uid: targetUid,
          displayName: targetName,
          email: target?.email || '',
          bannedAt: Date.now(),
        }),
        mutedUsers: arrayRemove(targetUid),
      });
    } catch (error) {
      throw friendlyRoomError(error, 'Could not remove that person. Try again.');
    }

    try {
      await deleteDoc(doc(db, 'rooms', targetRoomId, 'participants', targetUid));
    } catch (error) {
      console.warn('Could not delete removed participant', error);
    }
    try {
      await deleteDoc(doc(db, 'rooms', targetRoomId, 'presence', targetUid));
    } catch (error) {
      console.warn('Could not delete removed presence', error);
    }
    try {
      await deleteDoc(doc(db, 'rooms', targetRoomId, 'cursors', targetUid));
    } catch (error) {
      console.warn('Could not delete removed cursor', error);
    }

    // Best-effort cleanup of any pending audio signaling for the removed uid.
    try {
      const signalingRef = collection(db, 'rooms', targetRoomId, 'signaling');
      const [fromSnap, toSnap] = await Promise.all([
        getDocs(query(signalingRef, where('from', '==', targetUid))),
        getDocs(query(signalingRef, where('to', '==', targetUid))),
      ]);
      const stale = new Map();
      fromSnap.forEach((signalDoc) => stale.set(signalDoc.id, signalDoc.ref));
      toSnap.forEach((signalDoc) => stale.set(signalDoc.id, signalDoc.ref));
      await Promise.allSettled([...stale.values()].map((ref) => deleteDoc(ref)));
    } catch (error) {
      console.warn('Could not clean up signaling for removed person', error);
    }
  }, [uid]);

  const unbanUser = useCallback(async (targetUid) => {
    const targetRoomId = roomIdRef.current;
    const room = currentRoomRef.current;
    if (!targetRoomId || !room) throw new Error('You are not in a room right now.');
    if (!isRoomOwner(room, userRef.current)) {
      throw new Error('Only the room host can allow people back in.');
    }
    if (!targetUid) throw new Error('That person is not on the removed list.');

    const nextUids = (Array.isArray(room.banned_uids) ? room.banned_uids : []).filter(
      (value) => value !== targetUid,
    );
    const nextUsers = (Array.isArray(room.banned_users) ? room.banned_users : []).filter(
      (entry) => entry?.uid !== targetUid,
    );
    try {
      await updateDoc(doc(db, 'rooms', targetRoomId), {
        banned_uids: nextUids,
        banned_users: nextUsers,
      });
    } catch (error) {
      throw friendlyRoomError(error, 'Could not allow that person back in. Try again.');
    }
  }, []);

  const renameSelf = useCallback(
    async (rawName) => {
      const clean = cleanGuestName(rawName);
      if (!isGuest) throw new Error('Your name comes from your account.');
      if (!uid) throw new Error('Your session is not ready yet. Try again in a moment.');

      const targetRoomId = roomIdRef.current;
      if (targetRoomId && canUseFirestore) {
        try {
          await updateDoc(doc(db, 'rooms', targetRoomId, 'participants', uid), {
            displayName: clean,
          });
        } catch (error) {
          throw friendlyRoomError(error, 'Could not save your name right now. Try again.');
        }
        writeGuestName(uid, clean);
        setGuestName(clean);
        setDoc(
          doc(db, 'rooms', targetRoomId, 'presence', uid),
          { displayName: clean },
          { merge: true },
        ).catch((error) => console.warn('Could not update presence name', error));
        return;
      }

      writeGuestName(uid, clean);
      setGuestName(clean);
    },
    [canUseFirestore, isGuest, uid],
  );

  const saveVersionManual = useCallback(async () => {
    const targetRoomId = roomIdRef.current;
    if (!targetRoomId || !isRoomOwner(currentRoomRef.current, userRef.current)) {
      throw new Error('Only the room host can save versions.');
    }
    try {
      await writeVersionSnapshot(
        targetRoomId,
        codeRef.current,
        uid,
        sanitizeDisplayName(displayNameRef.current) || 'Host',
      );
    } catch (error) {
      throw friendlyRoomError(error, 'Could not save a version right now. Try again.');
    }
    showNotice('Version saved.', 'success');
  }, [showNotice, uid]);

  const restoreVersion = useCallback(async (version) => {
    const targetRoomId = roomIdRef.current;
    if (!targetRoomId || !isRoomOwner(currentRoomRef.current, userRef.current)) {
      throw new Error('Only the room host can restore versions.');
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
      showNotice('Version restored.', 'success');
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
  }, [showNotice]);

  const executeCode = useCallback(async () => {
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
          executed_by: uid,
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
  }, [uid]);

  const handleSendMessage = useCallback(
    async (text) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId) throw new Error('You are not in a room right now.');
      try {
        await addDoc(collection(db, 'rooms', targetRoomId, 'messages'), {
          content: text,
          sender: uid,
          displayName: sanitizeDisplayName(displayNameRef.current) || 'Guest',
          timestamp: Date.now(),
        });
      } catch (error) {
        throw friendlyRoomError(error, 'Could not send that message. Try again.');
      }
    },
    [uid],
  );

  const handleCursorChange = useCallback(
    (position) => {
      const targetRoomId = roomIdRef.current;
      if (!targetRoomId || !position) return;
      pendingCursorRef.current = {
        roomId: targetRoomId,
        position,
        displayName: sanitizeDisplayName(displayNameRef.current) || 'Guest',
      };
      if (cursorTimerRef.current) return;
      cursorTimerRef.current = setTimeout(() => {
        cursorTimerRef.current = null;
        const pending = pendingCursorRef.current;
        pendingCursorRef.current = null;
        if (!pending || roomIdRef.current !== pending.roomId) return;
        setDoc(doc(db, 'rooms', pending.roomId, 'cursors', uid), {
          position: pending.position,
          displayName: pending.displayName,
          lastUpdated: Date.now(),
        }).catch((error) => console.warn('Could not update cursor', error));
      }, CURSOR_WRITE_DELAY_MS);
    },
    [uid],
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

  const handleCopyEditorCode = useCallback(
    () => copyText(codeRef.current, 'editor'),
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
  const closeRoomSettings = useCallback(() => setShowRoomSettings(false), []);
  const closeVersionHistory = useCallback(() => setShowVersionHistory(false), []);
  const goToSignIn = useCallback(
    () => navigate('/login', { state: { from: '/codelab' } }),
    [navigate],
  );

  // Load owned, joined and open rooms when the lobby opens or the session changes.
  useEffect(() => {
    if (!canUseFirestore) {
      setMyRooms([]);
      setOpenRooms([]);
      setRoomsLoading(false);
      setRoomsError('');
      return;
    }
    loadRooms();
  }, [canUseFirestore, loadRooms]);

  // Handle /codelab?room=CODE links: join open rooms as a guest, create missing
  // rooms for any live session (guests included), or prefill the join form when
  // a password is needed. While the link resolves, a focused opening state is
  // shown instead of flashing the lobby.
  useEffect(() => {
    const search = location.search;
    const params = new URLSearchParams(search);
    if (!params.has('room')) {
      urlSearchDoneRef.current = '';
      setUrlResolving(false);
      return undefined;
    }
    if (urlSearchDoneRef.current === search) return undefined;

    if (!canUseFirestore) {
      urlSearchDoneRef.current = search;
      setUrlResolving(false);
      showNotice(
        'Live rooms are unavailable in an on-device guest session. Sign in and open the room link again to join.',
        'info',
      );
      navigate('/codelab', { replace: true });
      return undefined;
    }
    if (!uid) return undefined;

    let cancelled = false;
    urlSearchDoneRef.current = search;
    setUrlResolving(true);
    const rawRoom = params.get('room') || '';
    const cleanUrl = () => navigate('/codelab', { replace: true });
    const cancelResolve = () => {
      cancelled = true;
      setUrlResolving(false);
    };
    cancelUrlResolveRef.current = cancelResolve;

    const run = async () => {
      try {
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
          showNotice(
            'Could not check that room link right now. Check your connection and try again.',
            'error',
          );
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
        if (isRoomBanned(room, uid)) {
          showNotice('You were removed from that room by the host.', 'info');
          cleanUrl();
          return;
        }

        try {
          await joinRoom(room, '');
        } catch (error) {
          if (cancelled) return;
          if (error?.code === 'room/password-required') {
            prefillsJoinForm(codeValue, 'This room needs a password. Enter it below to join.');
            cleanUrl();
            return;
          }
          showNotice(error?.message || 'Could not join that room. Try again.', 'error');
          cleanUrl();
        }
      } finally {
        if (!cancelled) setUrlResolving(false);
      }
    };

    run();

    return () => {
      cancelled = true;
      if (cancelUrlResolveRef.current === cancelResolve) cancelUrlResolveRef.current = null;
      if (urlSearchDoneRef.current === search) urlSearchDoneRef.current = '';
    };
  }, [
    canUseFirestore,
    createRoom,
    joinRoom,
    location.search,
    navigate,
    prefillsJoinForm,
    showNotice,
    uid,
  ]);

  // Live room data, participants, chat, cursors and version history.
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
        if (isRoomBanned(data, uid)) {
          exitRoom({ notice: 'You were removed from this room by the host.', tone: 'info' });
          return;
        }
        if (data.is_active === false) {
          if (isRoomOwner(data, userRef.current)) exitRoom();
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
          showNotice(
            'Live updates for this room were interrupted. Rejoin the room to continue.',
            'error',
          );
        }
      },
    );

    const unsubscribeParticipants = onSnapshot(
      collection(db, 'rooms', roomId, 'participants'),
      (snapshot) => {
        if (cancelled || roomIdRef.current !== roomId) return;
        const list = snapshot.docs.map((participantDoc) => {
          const data = participantDoc.data() || {};
          return {
            uid: data.uid || participantDoc.id,
            displayName: data.displayName || 'Guest',
            email: data.email || '',
            isGuest: Boolean(data.isGuest),
            role: data.role || 'participant',
            joined_at: data.joined_at || '',
          };
        });
        setParticipants(list);

        // Sound cues for people arriving and leaving, measured against the
        // first snapshot so joining the room itself stays quiet.
        const nextIds = new Set(list.map((person) => person.uid));
        const baseline = participantBaselineRef.current;
        if (!baseline) {
          participantBaselineRef.current = nextIds;
        } else {
          let joined = false;
          let left = false;
          nextIds.forEach((id) => {
            if (id !== uid && !baseline.has(id)) joined = true;
          });
          baseline.forEach((id) => {
            if (id !== uid && !nextIds.has(id)) left = true;
          });
          participantBaselineRef.current = nextIds;
          if (soundEnabledRef.current) {
            if (joined) playSound('join');
            if (left) playSound('leave');
          }
        }

        const hasSelf = list.some((person) => person.uid === uid);
        const ownerNow = isRoomOwner(currentRoomRef.current, userRef.current);
        if (!hasSelf && !ownerNow && !leavingRef.current) {
          exitRoom({ notice: 'You were removed from that room by the host.', tone: 'info' });
        }
      },
      (error) => console.warn('Participants listener failed', error),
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

        // New messages from other people play a cue and count as unread while
        // the chat tab is not open in the sidebar.
        const baseline = messageBaselineRef.current;
        if (!baseline) {
          messageBaselineRef.current = new Set(list.map((item) => item.id));
          return;
        }
        const fresh = list.filter((item) => item.id && !baseline.has(item.id));
        if (fresh.length === 0) return;
        fresh.forEach((item) => baseline.add(item.id));
        const incoming = fresh.filter((item) => item.sender !== uid);
        if (incoming.length === 0) return;
        if (soundEnabledRef.current) playSound('message');
        if (!sidebarOpenRef.current || sidebarTabRef.current !== 'chat') {
          setUnreadCount((count) => count + incoming.length);
        }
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
          if (cursorDoc.id === uid) return;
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
        Object.entries(prev).forEach(([cursorUid, cursor]) => {
          if (typeof cursor.lastUpdated === 'number' && now - cursor.lastUpdated > CURSOR_STALE_MS) {
            changed = true;
          } else {
            next[cursorUid] = cursor;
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
      unsubscribeParticipants();
      unsubscribeChat();
      unsubscribeCursors();
      unsubscribeVersions();
    };
  }, [exitRoom, roomId, showNotice, uid]);

  // Hosts get an automatic snapshot every five minutes while the code is non-empty.
  useEffect(() => {
    if (!roomId || !isOwner) return undefined;
    const interval = setInterval(() => {
      const content = codeRef.current;
      if (!content.trim()) return;
      writeVersionSnapshot(
        roomId,
        content,
        uid,
        sanitizeDisplayName(displayNameRef.current) || 'Host',
      ).catch((error) => console.warn('Auto version save failed', error));
    }, AUTO_VERSION_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isOwner, roomId, uid]);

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
      if (pendingCursor && openRoomId && uid && pendingCursor.roomId === openRoomId) {
        setDoc(doc(db, 'rooms', openRoomId, 'cursors', uid), {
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
      if (openRoomId && uid) {
        deleteDoc(doc(db, 'rooms', openRoomId, 'cursors', uid)).catch(() => {});
      }
    };
  }, [uid]);

  if (!uid) return null;

  const canRun = canRunCodeLabLanguage(currentRoom?.language);
  const nameInitial = (displayName || 'G').trim().charAt(0).toUpperCase();
  const pendingRoomCode = urlResolving
    ? normalizeCode(new URLSearchParams(location.search).get('room') || '')
    : '';

  return (
    <div
      className={cn(
        'page-shell',
        currentRoom ? 'py-5 sm:py-6' : 'py-8 sm:py-12',
      )}
    >
      <NoticeBanner notice={notice} onDismiss={dismissNotice} />

      {currentRoom ? (
        <>
          <Header
            room={currentRoom}
            isOwner={isOwner}
            isGuest={isGuest}
            participants={participants}
            copied={copied}
            onCopyCode={() => handleCopyCode(currentRoom.room_id)}
            onCopyLink={() => handleCopyLink(currentRoom.room_id)}
            onLeave={leaveRoom}
            activeTab={sidebarTab}
            onOpenSidebarTab={openSidebarTab}
            sidebarOpen={sidebarOpen}
            chatButtonRef={chatButtonRef}
            unreadCount={unreadCount}
            soundEnabled={soundEnabled}
            onToggleSound={toggleSound}
            audio={audio}
            onOpenHistory={() => setShowVersionHistory(true)}
            onOpenSettings={() => setShowRoomSettings(true)}
          />

          <div
            className={cn(
              'mt-5 grid grid-cols-1 gap-5',
              sidebarOpen && 'lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start',
            )}
          >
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
                filename={getCodeLabFilename(currentRoom.language)}
                languageLabel={getCodeLabLanguageLabel(currentRoom.language)}
                copied={copied === 'editor'}
                onCopyCode={handleCopyEditorCode}
                fullscreen={editorFullscreen}
                onToggleFullscreen={toggleEditorFullscreen}
              />
            </div>

            <aside
              ref={sidebarRef}
              className={cn(
                'min-h-0 min-w-0 scroll-mt-24 flex-col',
                sidebarOpen
                  ? 'flex h-[440px] sm:h-[500px] lg:sticky lg:top-[4.5rem] lg:h-[calc(100vh_-_6.5rem)] lg:min-h-[520px] lg:max-h-[720px]'
                  : 'hidden',
              )}
            >
              <RoomSidebar
                className="h-full"
                activeTab={sidebarTab}
                onTabChange={selectSidebarTab}
                onClose={closeSidebar}
                unreadCount={unreadCount}
                peopleCount={participants.length}
                chatProps={{
                  messages: chatMessages,
                  currentUid: uid,
                  onSend: handleSendMessage,
                }}
                peopleProps={{
                  participants,
                  currentUid: uid,
                  isOwner,
                  mutedUsers: currentRoom.mutedUsers || [],
                  bannedUsers: getBannedUsers(currentRoom),
                  onlineUsers: audio.onlineUsers,
                  connectedIds: audio.connectedIds,
                  volumes: audio.volumes,
                  onVolumeChange: audio.handleVolumeChange,
                  onMuteToggle: toggleParticipantMuted,
                  onMuteAll: muteAllParticipants,
                  onUnmuteAll: unmuteAllParticipants,
                  onRemove: removeParticipant,
                  onUnban: unbanUser,
                  onRenameSelf: renameSelf,
                  canEditName: isGuest && canUseFirestore,
                  currentName: displayName,
                }}
              />
            </aside>
          </div>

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
      ) : urlResolving ? (
        <OpeningRoom
          code={isCompleteCode(pendingRoomCode) ? pendingRoomCode : ''}
          onCancel={() => {
            cancelUrlResolveRef.current?.();
            setUrlResolving(false);
            navigate('/codelab', { replace: true });
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <header className="max-w-2xl">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent-soft text-accent"
                >
                  <Code2 className="h-4 w-4" />
                </span>
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">
                  CodeLab
                </p>
              </div>
              <h1 className="mt-4 text-balance text-[30px] font-semibold leading-[1.08] tracking-tight text-text sm:text-[38px]">
                Write code{' '}
                <span className="font-display text-[1.08em] font-normal italic">together</span>, live.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-[15px]">
                Shared rooms with live editing, chat, audio and built-in code runs. Join with a room
                code or start your own. No account needed.
              </p>
            </header>

            {isGuest && (
              <div>
                {editingName ? (
                  <NameEditor
                    className="w-full max-w-xs"
                    initialName={displayName}
                    onSave={async (name) => {
                      await renameSelf(name);
                      setEditingName(false);
                      showNotice('Name updated.', 'success');
                    }}
                    onCancel={() => setEditingName(false)}
                  />
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-2/60 py-1 pl-1 pr-1.5">
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent"
                    >
                      {nameInitial}
                    </span>
                    <span className="text-[12.5px] text-muted">
                      You are <span className="font-medium text-text">{displayName}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="h-7 w-7 rounded-full"
                      onClick={() => setEditingName(true)}
                      aria-label="Edit your display name"
                      title="Edit your display name"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,370px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:gap-8">
            <Card className="max-w-xl p-2 lg:max-w-none">
              <div
                role="tablist"
                aria-label="Join or host a room"
                onKeyDown={handleLobbyTabKeyDown}
                className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1"
              >
                <button
                  ref={joinTabRef}
                  type="button"
                  role="tab"
                  id="lobby-tab-join"
                  aria-selected={lobbyTab === 'join'}
                  aria-controls="lobby-panel-join"
                  tabIndex={lobbyTab === 'join' ? 0 : -1}
                  onClick={() => setLobbyTab('join')}
                  className={cn(
                    'inline-flex h-10 items-center justify-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                    lobbyTab === 'join'
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-muted hover:text-text',
                  )}
                >
                  <DoorOpen className="h-4 w-4" aria-hidden="true" />
                  Join a room
                </button>
                <button
                  ref={hostTabRef}
                  type="button"
                  role="tab"
                  id="lobby-tab-host"
                  aria-selected={lobbyTab === 'host'}
                  aria-controls="lobby-panel-host"
                  tabIndex={lobbyTab === 'host' ? 0 : -1}
                  onClick={() => setLobbyTab('host')}
                  className={cn(
                    'inline-flex h-10 items-center justify-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                    lobbyTab === 'host'
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-muted hover:text-text',
                  )}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Host a room
                </button>
              </div>

              <div
                id="lobby-panel-join"
                role="tabpanel"
                aria-labelledby="lobby-tab-join"
                hidden={lobbyTab !== 'join'}
                className="p-3 pt-4 sm:p-4"
              >
                <JoinRoomForm
                  key={joinPrefill?.nonce ?? 'join'}
                  initialCode={joinPrefill?.code || ''}
                  hint={joinPrefill?.hint || ''}
                  onJoin={handleJoinByCode}
                  disabled={!canUseFirestore}
                  onSignIn={goToSignIn}
                />
              </div>
              <div
                id="lobby-panel-host"
                role="tabpanel"
                aria-labelledby="lobby-tab-host"
                hidden={lobbyTab !== 'host'}
                className="p-3 pt-4 sm:p-4"
              >
                <CreateRoomForm onCreate={createRoom} canCreate={canUseFirestore} onSignIn={goToSignIn} />
              </div>
            </Card>

            <div className="min-w-0 max-w-xl lg:max-w-none">
              <ActiveRooms
                myRooms={myRooms}
                openRooms={openRooms}
                loading={roomsLoading}
                error={roomsError}
                onRetry={loadRooms}
                onJoin={enterListedRoom}
                onCopyCode={handleCopyCode}
                onCopyLink={handleCopyLink}
                copied={copied}
                currentUser={user}
                canUseFirestore={canUseFirestore}
                onSignIn={goToSignIn}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
