import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Crown,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  Phone,
  UserMinus,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import NameEditor from './NameEditor';

function initialFor(name) {
  const trimmed = String(name || '').trim();
  return (trimmed[0] || 'G').toUpperCase();
}

/**
 * People panel for a CodeLab room. Shows who is in the room and online, lets
 * guests rename themselves, and gives the host mute, remove and unban tools.
 * Audio volume sliders appear for peers connected over WebRTC.
 */
export default function PeopleList({
  participants = [],
  currentUid = '',
  isOwner = false,
  mutedUsers = [],
  bannedUsers = [],
  onlineUsers = null,
  connectedIds = [],
  volumes = {},
  onVolumeChange,
  onMuteToggle,
  onMuteAll,
  onUnmuteAll,
  onRemove,
  onUnban,
  onRenameSelf,
  canEditName = false,
  currentName = '',
  className,
}) {
  const [editingUid, setEditingUid] = useState('');
  const [confirmingUid, setConfirmingUid] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [bulkBusy, setBulkBusy] = useState('');
  const [error, setError] = useState('');

  const mutedSet = useMemo(() => new Set(Array.isArray(mutedUsers) ? mutedUsers : []), [mutedUsers]);
  const connectedSet = useMemo(() => new Set(connectedIds || []), [connectedIds]);
  const onlineMap = useMemo(() => {
    if (!Array.isArray(onlineUsers)) return null;
    const map = new Map();
    onlineUsers.forEach((person) => {
      if (person?.id) map.set(person.id, person);
    });
    return map;
  }, [onlineUsers]);

  const isOnline = (uid) => {
    if (uid === currentUid) return true;
    if (!onlineMap) return true;
    return onlineMap.has(uid);
  };

  const sorted = useMemo(() => {
    const list = [...participants].filter((person) => person && person.uid);
    const online = (uid) => {
      if (uid === currentUid) return true;
      if (!onlineMap) return true;
      return onlineMap.has(uid);
    };
    return list.sort((a, b) => {
      const aOwner = a.role === 'owner';
      const bOwner = b.role === 'owner';
      if (aOwner !== bOwner) return aOwner ? -1 : 1;
      const aSelf = a.uid === currentUid;
      const bSelf = b.uid === currentUid;
      if (aSelf !== bSelf) return aSelf ? -1 : 1;
      const aOnline = online(a.uid);
      const bOnline = online(b.uid);
      if (aOnline !== bOnline) return aOnline ? -1 : 1;
      return String(a.displayName || '').localeCompare(String(b.displayName || ''));
    });
  }, [participants, currentUid, onlineMap]);

  const others = sorted.filter((person) => person.uid !== currentUid);
  const onlineCount = sorted.filter((person) => isOnline(person.uid)).length;
  const allOthersMuted = others.length > 0 && others.every((person) => mutedSet.has(person.uid));
  const anyMuted = sorted.some((person) => mutedSet.has(person.uid));

  const runRowAction = async (key, action) => {
    if (busyKey || bulkBusy) return;
    setError('');
    setBusyKey(key);
    try {
      await action();
      return true;
    } catch (actionError) {
      setError(actionError?.message || 'Could not update that person. Try again.');
      return false;
    } finally {
      setBusyKey('');
    }
  };

  const runBulk = async (kind, action) => {
    if (!action || busyKey || bulkBusy) return;
    setError('');
    setBulkBusy(kind);
    try {
      await action();
    } catch (actionError) {
      setError(actionError?.message || 'Could not update room audio. Try again.');
    } finally {
      setBulkBusy('');
    }
  };

  const handleConfirmRemove = async (person) => {
    if (!onRemove) return;
    const ok = await runRowAction(`remove:${person.uid}`, () => onRemove(person));
    if (ok) setConfirmingUid('');
  };

  const summary = onlineMap
    ? `${onlineCount} online of ${sorted.length}`
    : sorted.length === 1
      ? '1 person in this room'
      : `${sorted.length} people in this room`;

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <p className="text-[12px] text-muted">{summary}</p>
        {isOwner && (onMuteAll || onUnmuteAll) && others.length > 0 && (
          <div className="flex items-center gap-1">
            {onMuteAll && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[12px]"
                onClick={() => runBulk('mute', onMuteAll)}
                disabled={Boolean(bulkBusy) || Boolean(busyKey) || allOthersMuted}
              >
                {bulkBusy === 'mute' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Mute all
              </Button>
            )}
            {onUnmuteAll && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[12px]"
                onClick={() => runBulk('unmute', onUnmuteAll)}
                disabled={Boolean(bulkBusy) || Boolean(busyKey) || !anyMuted}
              >
                {bulkBusy === 'unmute' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Unmute all
              </Button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mx-4 mt-3 flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {sorted.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[13px] text-muted">
            No one is listed yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {sorted.map((person) => {
              const self = person.uid === currentUid;
              const isHost = person.role === 'owner';
              const online = isOnline(person.uid);
              const presence = onlineMap?.get(person.uid);
              const muted = mutedSet.has(person.uid);
              const connected = !self && connectedSet.has(person.uid);
              const rowBusy = busyKey.endsWith(`:${person.uid}`);
              const confirming = confirmingUid === person.uid;
              const editing = editingUid === person.uid;
              const canModerate = isOwner && !self && !isHost && Boolean(onMuteToggle || onRemove);
              const canEditSelf = self && canEditName && Boolean(onRenameSelf);

              let status = person.isGuest ? 'Guest' : 'Member';
              if (muted) status = 'Muted by host';
              else if (onlineMap) {
                if (presence?.audioActive) status = 'In audio';
                else if (online) status = 'Online';
                else status = 'Offline';
              }

              return (
                <li
                  key={person.uid}
                  className="rounded-lg border border-border bg-surface-2/40 px-2.5 py-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="relative mt-0.5 shrink-0">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-full border text-[12px] font-semibold',
                          isHost
                            ? 'border-accent/25 bg-accent-soft text-accent'
                            : 'border-border bg-surface-3 text-text',
                        )}
                      >
                        {initialFor(person.displayName)}
                      </span>
                      {onlineMap && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface',
                            online ? 'bg-success' : 'bg-subtle',
                          )}
                        />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-text">
                          {self ? currentName || person.displayName || 'You' : person.displayName || 'Guest'}
                        </span>
                        {self && <Badge variant="outline">You</Badge>}
                        {isHost && (
                          <Badge variant="default">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Host
                          </Badge>
                        )}
                        {!isHost && person.isGuest && <Badge variant="secondary">Guest</Badge>}
                        {presence?.audioActive && !muted && (
                          <span title="In audio" className="text-success">
                            <Phone className="h-3 w-3" aria-hidden="true" />
                            <span className="sr-only">In audio</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted">
                        {muted && <MicOff className="h-3 w-3 shrink-0 text-warning" aria-hidden="true" />}
                        {status}
                        {!onlineMap && !person.isGuest && person.email ? ` · ${person.email}` : ''}
                      </p>

                      {connected && onVolumeChange && (
                        <div className="mt-2 flex items-center gap-2">
                          <Volume2 className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={Math.round((volumes[person.uid] ?? 1) * 100)}
                            onChange={(event) => onVolumeChange(person.uid, event.target.value)}
                            aria-label={`Volume for ${person.displayName || 'participant'}`}
                            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-accent"
                          />
                        </div>
                      )}

                      {editing && canEditSelf && (
                        <NameEditor
                          className="mt-2"
                          initialName={currentName || person.displayName}
                          onSave={async (name) => {
                            await onRenameSelf(name);
                            setEditingUid('');
                          }}
                          onCancel={() => setEditingUid('')}
                        />
                      )}
                    </div>

                    {(canModerate || canEditSelf) && !confirming && !editing && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        {canEditSelf && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="h-8 w-8"
                            onClick={() => {
                              setError('');
                              setEditingUid(person.uid);
                            }}
                            aria-label="Edit your name"
                            title="Edit your name"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        {canModerate && onMuteToggle && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="h-8 w-8"
                            onClick={() =>
                              runRowAction(`mute:${person.uid}`, () => onMuteToggle(person.uid))
                            }
                            disabled={rowBusy || Boolean(bulkBusy)}
                            aria-label={muted ? `Unmute ${person.displayName}` : `Mute ${person.displayName}`}
                            title={muted ? 'Allow microphone' : 'Mute microphone'}
                          >
                            {rowBusy && busyKey.startsWith('mute:') ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : muted ? (
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </Button>
                        )}
                        {canModerate && onRemove && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="h-8 w-8 text-muted hover:text-danger"
                            onClick={() => {
                              setError('');
                              setConfirmingUid(person.uid);
                            }}
                            disabled={rowBusy || Boolean(bulkBusy)}
                            aria-label={`Remove ${person.displayName}`}
                            title="Remove from room"
                          >
                            <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {confirming && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/25 bg-danger/10 px-2.5 py-2">
                      <p className="min-w-0 flex-1 text-[12px] leading-snug text-danger">
                        Remove {person.displayName || 'this person'}? They cannot rejoin unless you allow it.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="danger"
                          size="sm"
                          className="h-7 px-2.5 text-[12px]"
                          onClick={() => handleConfirmRemove(person)}
                          disabled={rowBusy || Boolean(bulkBusy)}
                        >
                          {rowBusy && busyKey.startsWith('remove:') && (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          )}
                          Remove
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-7 px-2.5 text-[12px]"
                          onClick={() => setConfirmingUid('')}
                          disabled={rowBusy || Boolean(bulkBusy)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {isOwner && onUnban && bannedUsers.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="px-1 text-[11px] font-medium uppercase tracking-[0.12em] text-subtle">
              Removed people
            </p>
            <p className="mt-1 px-1 text-[12px] leading-relaxed text-muted">
              They cannot rejoin the room until you allow them back.
            </p>
            <ul className="mt-2 space-y-1.5">
              {bannedUsers.map((person) => {
                const key = `unban:${person.uid}`;
                const rowBusy = busyKey === key;
                return (
                  <li
                    key={person.uid}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/40 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-text">
                        {person.displayName || 'Guest'}
                      </p>
                      <p className="truncate text-[11.5px] text-muted">{person.email || 'Guest session'}</p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="h-7 shrink-0 px-2.5 text-[12px]"
                      onClick={() => runRowAction(key, () => onUnban(person.uid))}
                      disabled={rowBusy || Boolean(busyKey) || Boolean(bulkBusy)}
                    >
                      {rowBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Allow rejoin
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
