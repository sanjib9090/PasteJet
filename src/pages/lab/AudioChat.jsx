import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Mic, MicOff, Phone, PhoneOff, Settings, Volume2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/ui/modal';
import { db } from '../../firebase';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 10,
};

// Presence heartbeats run every 30 seconds; users who stop sending them drop
// off the participant list after this window.
const PRESENCE_FRESH_MS = 75_000;

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function micErrorMessage(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Allow microphone permission in your browser and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is in use by another app.';
  }
  return 'Could not start audio. Check your microphone and try again.';
}

function isFreshPresence(data) {
  if (typeof data?.lastActive !== 'number') return true;
  return Date.now() - data.lastActive < PRESENCE_FRESH_MS;
}

export default function AudioChat({ roomId, userId, displayName, isAdmin }) {
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [forcedMuted, setForcedMuted] = useState(false);
  const [error, setError] = useState('');
  const [activeConnections, setActiveConnections] = useState([]);
  const [activeUsers, setActiveUsers] = useState([]);
  const [mutedUsers, setMutedUsers] = useState([]);
  const [callDuration, setCallDuration] = useState(0);
  const [volumes, setVolumes] = useState({});
  const [showManageModal, setShowManageModal] = useState(false);
  const [manageError, setManageError] = useState('');
  const [manageBusy, setManageBusy] = useState(false);

  const localAudioRef = useRef(null);
  const remoteAudiosRef = useRef({});
  const peersRef = useRef({});
  const localStreamRef = useRef(null);
  const initiatedCallsRef = useRef(new Set());
  const candidateQueueRef = useRef({});
  const callStartTimeRef = useRef(null);
  const isAudioActiveRef = useRef(false);
  const forcedMutedRef = useRef(false);
  const mutedUsersRef = useRef([]);
  const volumesRef = useRef({});
  const activeSessionRef = useRef(0);

  const teardownAudio = useCallback(
    ({ updatePresence = true } = {}) => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
      }
      Object.values(peersRef.current).forEach((pc) => {
        try {
          pc.onicecandidate = null;
          pc.ontrack = null;
          pc.oniceconnectionstatechange = null;
          pc.close();
        } catch {
          // Connection already closed.
        }
      });
      peersRef.current = {};
      Object.values(remoteAudiosRef.current).forEach((audio) => {
        try {
          audio.pause();
          audio.srcObject = null;
        } catch {
          // Audio element already released.
        }
      });
      remoteAudiosRef.current = {};
      candidateQueueRef.current = {};
      initiatedCallsRef.current.clear();
      if (localAudioRef.current) localAudioRef.current.srcObject = null;
      callStartTimeRef.current = null;

      isAudioActiveRef.current = false;
      setIsAudioActive(false);
      setIsMuted(false);
      setActiveConnections([]);
      volumesRef.current = {};
      setVolumes({});
      setCallDuration(0);
      setShowManageModal(false);
      setManageBusy(false);
      setManageError('');
      setError('');

      if (updatePresence && roomId && userId) {
        setDoc(
          doc(db, 'rooms', roomId, 'presence', userId),
          { audioActive: false, lastActive: Date.now() },
          { merge: true },
        ).catch((err) => console.warn('Could not update audio presence', err));
      }
    },
    [roomId, userId],
  );

  const setupPeerConnection = useCallback(
    (pc, remoteUserId) => {
      pc.onicecandidate = async (event) => {
        if (!event.candidate) return;
        try {
          await addDoc(collection(db, 'rooms', roomId, 'signaling'), {
            type: 'candidate',
            from: userId,
            to: remoteUserId,
            data: {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            },
            timestamp: Date.now(),
          });
        } catch (err) {
          console.warn('Could not send ICE candidate', err);
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0];
        if (!stream) return;
        let audio = remoteAudiosRef.current[remoteUserId];
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          remoteAudiosRef.current[remoteUserId] = audio;
        }
        audio.volume = volumesRef.current[remoteUserId] ?? 1;
        audio.srcObject = stream;
        audio.play().catch((err) => {
          console.warn('Could not play remote audio', err);
          setError('Your browser blocked remote audio. Click Start audio or interact with the page to allow playback.');
        });
        setActiveConnections((prev) =>
          prev.includes(remoteUserId) ? prev : [...prev, remoteUserId],
        );
      };

      pc.oniceconnectionstatechange = () => {
        if (peersRef.current[remoteUserId] !== pc) return;
        const state = pc.iceConnectionState;
        if (state === 'disconnected' || state === 'failed' || state === 'closed') {
          console.warn(`Audio connection ${state}`, remoteUserId);
          const audio = remoteAudiosRef.current[remoteUserId];
          if (audio) {
            try {
              audio.pause();
              audio.srcObject = null;
            } catch {
              // Ignore release errors.
            }
            delete remoteAudiosRef.current[remoteUserId];
          }
          try {
            pc.close();
          } catch {
            // Already closed.
          }
          delete peersRef.current[remoteUserId];
          delete candidateQueueRef.current[remoteUserId];
          initiatedCallsRef.current.delete(remoteUserId);
          delete volumesRef.current[remoteUserId];
          setActiveConnections((prev) => prev.filter((id) => id !== remoteUserId));
          setVolumes((prev) => {
            if (!(remoteUserId in prev)) return prev;
            const next = { ...prev };
            delete next[remoteUserId];
            return next;
          });
        } else if (state === 'connected') {
          setActiveConnections((prev) =>
            prev.includes(remoteUserId) ? prev : [...prev, remoteUserId],
          );
        }
      };
    },
    [roomId, userId],
  );

  const flushQueuedCandidates = useCallback(
    async (pc, remoteUserId) => {
      const queue = candidateQueueRef.current[remoteUserId] || [];
      candidateQueueRef.current[remoteUserId] = [];
      for (const entry of queue) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(entry.candidate));
        } catch (err) {
          console.warn('Could not apply ICE candidate', err);
        }
        try {
          await deleteDoc(entry.ref ?? doc(db, 'rooms', roomId, 'signaling', entry.docId));
        } catch (err) {
          console.warn('Could not clear ICE candidate', err);
        }
      }
    },
    [roomId],
  );

  const initiateCall = useCallback(
    async (remoteUserId) => {
      try {
        let pc = peersRef.current[remoteUserId];
        if (!pc || pc.signalingState === 'closed') {
          pc = new RTCPeerConnection(ICE_CONFIG);
          peersRef.current[remoteUserId] = pc;
          candidateQueueRef.current[remoteUserId] = candidateQueueRef.current[remoteUserId] || [];
          setupPeerConnection(pc, remoteUserId);
          if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
              pc.addTrack(track, localStreamRef.current);
            });
          }
        } else if (pc.signalingState !== 'stable') {
          return;
        }

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await addDoc(collection(db, 'rooms', roomId, 'signaling'), {
          type: 'offer',
          from: userId,
          to: remoteUserId,
          data: { sdp: offer.sdp, type: offer.type },
          timestamp: Date.now(),
        });
      } catch (err) {
        console.warn('Could not start audio call', err);
        initiatedCallsRef.current.delete(remoteUserId);
      }
    },
    [roomId, userId, setupPeerConnection],
  );

  const startAudio = useCallback(async () => {
    if (isAudioActiveRef.current) return;
    const session = activeSessionRef.current;
    if (!session) return;
    if (
      typeof RTCPeerConnection === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setError('Audio calls are not supported in this browser.');
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true },
      });
    } catch (err) {
      console.warn('Microphone access failed', err);
      if (activeSessionRef.current === session) setError(micErrorMessage(err));
      return;
    }

    // The user may have left the room while the permission prompt was open.
    if (activeSessionRef.current !== session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    localStreamRef.current = stream;
    if (localAudioRef.current) {
      localAudioRef.current.srcObject = stream;
      localAudioRef.current.play().catch(() => {});
    }

    if (mutedUsersRef.current.includes(userId)) {
      forcedMutedRef.current = true;
      setForcedMuted(true);
      stream.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      setIsMuted(true);
    }

    Object.values(peersRef.current).forEach((pc) => {
      if (!pc || pc.signalingState === 'closed') return;
      stream.getTracks().forEach((track) => {
        try {
          pc.addTrack(track, stream);
        } catch (err) {
          console.warn('Could not attach microphone to call', err);
        }
      });
    });

    isAudioActiveRef.current = true;
    setIsAudioActive(true);
    setError('');

    const presenceRef = doc(db, 'rooms', roomId, 'presence', userId);
    try {
      await setDoc(
        presenceRef,
        {
          lastActive: Date.now(),
          userId,
          audioActive: true,
          displayName: displayName || userId,
        },
        { merge: true },
      );
    } catch (err) {
      console.warn('Could not announce audio presence', err);
    }

    if (activeSessionRef.current !== session) {
      // The room closed while presence was being written; undo the flag.
      setDoc(presenceRef, { audioActive: false }, { merge: true }).catch(() => {});
      return;
    }

    try {
      const snapshot = await getDocs(collection(db, 'rooms', roomId, 'presence'));
      if (activeSessionRef.current !== session) return;
      snapshot.forEach((presenceDoc) => {
        const remoteId = presenceDoc.id;
        const data = presenceDoc.data() || {};
        if (remoteId === userId || !data.audioActive || !isFreshPresence(data)) return;
        // Only the participant with the smaller id starts the call to avoid
        // both sides sending offers at the same time.
        if (!(String(userId) < String(remoteId))) return;
        if (initiatedCallsRef.current.has(remoteId)) return;
        initiatedCallsRef.current.add(remoteId);
        initiateCall(remoteId);
      });
    } catch (err) {
      console.warn('Could not read room presence', err);
    }
  }, [roomId, userId, displayName, initiateCall]);

  useEffect(() => {
    if (!roomId || !userId) return undefined;

    activeSessionRef.current += 1;
    const session = activeSessionRef.current;
    let active = true;
    setError('');

    const roomRef = doc(db, 'rooms', roomId);
    const presenceRef = doc(db, 'rooms', roomId, 'presence', userId);
    const signalingRef = collection(db, 'rooms', roomId, 'signaling');

    const unsubscribeRoom = onSnapshot(
      roomRef,
      (snapshot) => {
        if (!active) return;
        const data = snapshot.data() || {};
        const list = Array.isArray(data.mutedUsers) ? data.mutedUsers : [];
        mutedUsersRef.current = list;
        setMutedUsers(list);

        if (list.includes(userId)) {
          forcedMutedRef.current = true;
          setForcedMuted(true);
          if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((track) => {
              track.enabled = false;
            });
            if (isAudioActiveRef.current) setIsMuted(true);
          }
        } else {
          forcedMutedRef.current = false;
          setForcedMuted(false);
        }
      },
      (err) => {
        console.warn('Room audio settings are unavailable', err);
      },
    );

    setDoc(
      presenceRef,
      {
        lastActive: Date.now(),
        userId,
        audioActive: isAudioActiveRef.current,
        displayName: displayName || userId,
      },
      { merge: true },
    ).catch((err) => console.warn('Could not announce presence', err));

    const presenceInterval = setInterval(() => {
      setDoc(
        presenceRef,
        { lastActive: Date.now(), displayName: displayName || userId },
        { merge: true },
      ).catch((err) => console.warn('Presence heartbeat failed', err));
    }, 30000);

    const unsubscribePresence = onSnapshot(
      collection(db, 'rooms', roomId, 'presence'),
      (snapshot) => {
        if (!active) return;
        const now = Date.now();
        const users = [];
        snapshot.forEach((presenceDoc) => {
          if (presenceDoc.id === userId) return;
          const data = presenceDoc.data() || {};
          const fresh = typeof data.lastActive !== 'number' || now - data.lastActive < PRESENCE_FRESH_MS;
          if (!fresh) return;
          users.push({
            id: presenceDoc.id,
            displayName: data.displayName || presenceDoc.id,
            audioActive: Boolean(data.audioActive),
            lastActive: data.lastActive || 0,
          });
        });
        users.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setActiveUsers(users);

        if (!isAudioActiveRef.current) return;
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added' && change.type !== 'modified') return;
          const remoteId = change.doc.id;
          const data = change.doc.data() || {};
          if (remoteId === userId || !data.audioActive) return;
          if (typeof data.lastActive === 'number' && now - data.lastActive >= PRESENCE_FRESH_MS) return;
          if (!(String(userId) < String(remoteId))) return;
          if (initiatedCallsRef.current.has(remoteId)) return;
          initiatedCallsRef.current.add(remoteId);
          initiateCall(remoteId);
        });
      },
      (err) => {
        console.warn('Presence listener error', err);
      },
    );

    const unsubscribeSignaling = onSnapshot(
      query(signalingRef, where('to', '==', userId)),
      (snapshot) => {
        if (!active) return;
        const changes = snapshot.docChanges().filter((change) => change.type === 'added');
        if (changes.length === 0) return;

        (async () => {
          for (const change of changes) {
            if (!active) return;
            const payload = change.doc.data() || {};
            const { type, from, data } = payload;
            if (!from || from === userId) continue;

            try {
              let pc = peersRef.current[from];
              if (!pc) {
                pc = new RTCPeerConnection(ICE_CONFIG);
                peersRef.current[from] = pc;
                candidateQueueRef.current[from] = candidateQueueRef.current[from] || [];
                setupPeerConnection(pc, from);
                if (localStreamRef.current) {
                  localStreamRef.current.getTracks().forEach((track) => {
                    pc.addTrack(track, localStreamRef.current);
                  });
                }
              }

              if (type === 'offer') {
                if (!localStreamRef.current) {
                  await startAudio();
                }
                if (pc.signalingState !== 'stable') {
                  console.warn('Ignoring offer in unexpected state', pc.signalingState);
                  await deleteDoc(change.doc.ref).catch(() => {});
                  continue;
                }
                await pc.setRemoteDescription(new RTCSessionDescription(data));
                await flushQueuedCandidates(pc, from);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await addDoc(signalingRef, {
                  type: 'answer',
                  from: userId,
                  to: from,
                  data: { sdp: answer.sdp, type: answer.type },
                  timestamp: Date.now(),
                });
                await deleteDoc(change.doc.ref).catch(() => {});
              } else if (type === 'answer') {
                if (pc.signalingState !== 'have-local-offer') {
                  console.warn('Ignoring answer in unexpected state', pc.signalingState);
                  await deleteDoc(change.doc.ref).catch(() => {});
                  continue;
                }
                await pc.setRemoteDescription(new RTCSessionDescription(data));
                await flushQueuedCandidates(pc, from);
                await deleteDoc(change.doc.ref).catch(() => {});
              } else if (type === 'candidate' && data) {
                if (!pc || !pc.remoteDescription) {
                  candidateQueueRef.current[from] = candidateQueueRef.current[from] || [];
                  candidateQueueRef.current[from].push({
                    candidate: data,
                    docId: change.doc.id,
                    ref: change.doc.ref,
                  });
                } else {
                  try {
                    await pc.addIceCandidate(new RTCIceCandidate(data));
                  } catch (err) {
                    console.warn('Could not add ICE candidate', err);
                  }
                  await deleteDoc(change.doc.ref).catch(() => {});
                }
              }
            } catch (err) {
              console.warn(`Could not process ${type || 'signaling'} message`, err);
            }
          }
        })();
      },
      (err) => {
        console.warn('Signaling listener error', err);
      },
    );

    return () => {
      active = false;
      activeSessionRef.current += 1;
      clearInterval(presenceInterval);
      unsubscribeRoom();
      unsubscribePresence();
      unsubscribeSignaling();
      teardownAudio({ updatePresence: false });
      setDoc(
        presenceRef,
        { audioActive: false, lastActive: Date.now() },
        { merge: true },
      ).catch(() => {});
    };
  }, [roomId, userId, displayName, setupPeerConnection, flushQueuedCandidates, initiateCall, startAudio, teardownAudio]);

  useEffect(() => {
    if (!isAudioActive) return undefined;
    callStartTimeRef.current = Date.now();
    setCallDuration(0);
    const timer = setInterval(() => {
      if (callStartTimeRef.current) {
        setCallDuration(Math.floor((Date.now() - callStartTimeRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isAudioActive]);

  const toggleMute = () => {
    if (!localStreamRef.current || forcedMutedRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (remoteUserId, rawValue) => {
    const value = Math.max(0, Math.min(1, Number(rawValue) / 100));
    volumesRef.current = { ...volumesRef.current, [remoteUserId]: value };
    setVolumes((prev) => ({ ...prev, [remoteUserId]: value }));
    const audio = remoteAudiosRef.current[remoteUserId];
    if (audio) audio.volume = value;
  };

  const muteAllUsers = async () => {
    if (!isAdmin) return;
    setManageBusy(true);
    setManageError('');
    try {
      const snapshot = await getDocs(collection(db, 'rooms', roomId, 'presence'));
      const targets = [];
      snapshot.forEach((presenceDoc) => {
        const data = presenceDoc.data() || {};
        if (presenceDoc.id === userId || !isFreshPresence(data)) return;
        targets.push(presenceDoc.id);
      });
      await updateDoc(doc(db, 'rooms', roomId), { mutedUsers: targets });
    } catch (err) {
      console.warn('Mute everyone failed', err);
      setManageError('Could not mute everyone right now. Try again.');
    } finally {
      setManageBusy(false);
    }
  };

  const unmuteAllUsers = async () => {
    if (!isAdmin) return;
    setManageBusy(true);
    setManageError('');
    try {
      await updateDoc(doc(db, 'rooms', roomId), { mutedUsers: [] });
    } catch (err) {
      console.warn('Unmute everyone failed', err);
      setManageError('Could not unmute everyone right now. Try again.');
    } finally {
      setManageBusy(false);
    }
  };

  const toggleMuteUser = async (targetUserId) => {
    if (!isAdmin) return;
    setManageBusy(true);
    setManageError('');
    try {
      const roomRef = doc(db, 'rooms', roomId);
      if (mutedUsers.includes(targetUserId)) {
        await updateDoc(roomRef, { mutedUsers: arrayRemove(targetUserId) });
      } else {
        await updateDoc(roomRef, { mutedUsers: arrayUnion(targetUserId) });
      }
    } catch (err) {
      console.warn('Could not update participant mute', err);
      setManageError('Could not update that participant. Try again.');
    } finally {
      setManageBusy(false);
    }
  };

  const openManageModal = () => {
    setManageError('');
    setShowManageModal(true);
  };

  const closeManageModal = () => {
    if (manageBusy) return;
    setManageError('');
    setShowManageModal(false);
  };

  const connectedPeople = activeConnections.map((id) => ({
    id,
    name: activeUsers.find((entry) => entry.id === id)?.displayName || id,
  }));

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 p-4 sm:p-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <CardTitle className="text-sm">Audio</CardTitle>
              <p className="text-[11px] text-muted">
                {isAudioActive ? `Live for ${formatDuration(callDuration)}` : 'Talk with the room'}
              </p>
            </div>
          </div>
          {isAdmin && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={openManageModal}
              aria-label="Manage audio"
              title="Manage audio"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-3 p-4 pt-0 sm:p-4 sm:pt-0">
          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            {isAudioActive ? (
              <Button
                variant="destructive"
                size="sm"
                className="flex-1"
                onClick={() => teardownAudio()}
              >
                <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                End audio
              </Button>
            ) : (
              <Button size="sm" className="flex-1" onClick={startAudio}>
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                Start audio
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={toggleMute}
              disabled={!isAudioActive || forcedMuted}
            >
              {forcedMuted || isMuted ? (
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {forcedMuted ? 'Muted by host' : isMuted ? 'Unmute' : 'Mute'}
            </Button>
          </div>

          {!isAudioActive && (
            <p className="text-[12px] leading-relaxed text-muted">
              Join audio to talk. Your browser will ask for microphone access.
            </p>
          )}

          {connectedPeople.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-subtle">
                Connected
              </p>
              {connectedPeople.map((person) => (
                <div key={person.id} className="flex items-center gap-2">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <span className="w-20 shrink-0 truncate text-[12px] text-text">{person.name}</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round((volumes[person.id] ?? 1) * 100)}
                    onChange={(event) => handleVolumeChange(person.id, event.target.value)}
                    aria-label={`Volume for ${person.name}`}
                    className="h-1.5 flex-1 cursor-pointer accent-accent"
                  />
                </div>
              ))}
            </div>
          )}

          <audio ref={localAudioRef} muted autoPlay className="hidden" />
        </CardContent>
      </Card>

      <Modal
        open={isAdmin && showManageModal}
        onClose={closeManageModal}
        title="Manage audio"
        description="Mute people in this room. They stay muted until you unmute them."
        size="md"
      >
        <div className="space-y-4">
          {manageError && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {manageError}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={muteAllUsers}
              disabled={manageBusy}
            >
              Mute everyone
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={unmuteAllUsers}
              disabled={manageBusy}
            >
              Unmute everyone
            </Button>
          </div>

          <div className="space-y-2">
            <p className="text-[12px] font-medium text-muted">People in this room</p>
            {activeUsers.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[13px] text-muted">
                No one else is here yet.
              </p>
            ) : (
              activeUsers.map((person) => {
                const muted = mutedUsers.includes(person.id);
                return (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-text">{person.displayName}</p>
                      <p className="text-[11px] text-subtle">
                        {muted ? 'Muted by host' : person.audioActive ? 'In audio' : 'Online'}
                      </p>
                    </div>
                    <Button
                      variant={muted ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => toggleMuteUser(person.id)}
                      disabled={manageBusy}
                    >
                      {muted ? 'Unmute' : 'Mute'}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
