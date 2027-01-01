import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Globe2,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { formatDate } from '../../lib/dates';
import { isPasswordProtected } from '../../lib/passwords';
import {
  getCodeLabLanguageLabel,
  getRoomCreatedAt,
  getRoomName,
  getRoomOwnerName,
  isRoomOwner,
  isRoomPrivate,
} from '../../lib/codelab';
import { cn } from '../../lib/utils';

const ROOM_GRID = 'grid grid-cols-1 gap-2 2xl:grid-cols-2';
const ROOM_ITEM =
  'flex flex-col gap-2.5 rounded-lg border border-border/70 bg-surface/60 p-3 transition-colors hover:border-border-strong hover:bg-surface-2/50 sm:flex-row sm:items-center sm:justify-between';

function RoomIcon({ room }) {
  const locked = isPasswordProtected(room);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
        locked
          ? 'border-warning/25 bg-warning/10 text-warning'
          : 'border-border bg-surface-2 text-accent',
      )}
    >
      {locked ? <KeyRound className="h-4 w-4" /> : <Code2 className="h-4 w-4" />}
    </span>
  );
}

function RoomMeta({ room, isOwner }) {
  const roomId = room.room_id;
  const created = formatDate(getRoomCreatedAt(room));
  const hostName = getRoomOwnerName(room) === 'Host' ? room.created_by : getRoomOwnerName(room);
  const privateRoom = isRoomPrivate(room);
  const passwordRoom = isPasswordProtected(room);
  const hasHost = !isOwner && (room.owner_name || room.created_by);

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1.5">
        <p className="truncate text-[13px] font-medium text-text">{getRoomName(room)}</p>
        {isOwner && (
          <Badge variant="default" className="shrink-0">
            Host
          </Badge>
        )}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-snug text-muted">
        <span className="font-mono text-[11px] tracking-[0.14em] text-text/80">{roomId}</span>
        <span>{getCodeLabLanguageLabel(room.language)}</span>
        {privateRoom && (
          <span className="inline-flex items-center gap-1 text-warning">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Private
          </span>
        )}
        {passwordRoom && (
          <span className="inline-flex items-center gap-1">
            <KeyRound className="h-3 w-3" aria-hidden="true" />
            Password
          </span>
        )}
        {hasHost && <span className="truncate">Hosted by {hostName}</span>}
        {created && <span className="hidden sm:inline">Created {created}</span>}
      </div>
    </div>
  );
}

function CopyButtons({ roomId, copied, onCopyCode, onCopyLink }) {
  const codeCopied = copied === `code:${roomId}`;
  const linkCopied = copied === `link:${roomId}`;
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => onCopyCode(roomId)}
        aria-label={codeCopied ? 'Room code copied' : 'Copy room code'}
        title="Copy room code"
      >
        {codeCopied ? (
          <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => onCopyLink(roomId)}
        aria-label={linkCopied ? 'Room link copied' : 'Copy room link'}
        title="Copy room link"
      >
        {linkCopied ? (
          <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
        ) : (
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </Button>
    </>
  );
}

function RoomCount({ loading, loadingLabel, count }) {
  if (loading) {
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-[12px] text-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {loadingLabel}
      </span>
    );
  }
  if (!count) return null;
  return (
    <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted">
      {count === 1 ? '1 room' : `${count} rooms`}
    </span>
  );
}

function SectionHeading({ id, icon: Icon, title, description, meta }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-0.5">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent"
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div>
          <h2 id={id} className="text-[13px] font-semibold leading-tight tracking-tight text-text">
            {title}
          </h2>
          <p className="text-[12px] leading-snug text-muted">{description}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">{meta}</div>
    </div>
  );
}

function SkeletonRow() {
  return (
    <li className="flex animate-pulse items-center gap-3 rounded-lg border border-border/70 p-3">
      <div className="h-8 w-8 shrink-0 rounded-lg bg-surface-2" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-3 w-36 max-w-[60%] rounded bg-surface-3" />
        <div className="h-2.5 w-52 max-w-[85%] rounded bg-surface-2" />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <div className="h-8 w-14 rounded-lg bg-surface-2" />
        <div className="h-8 w-8 rounded-lg bg-surface-2" />
      </div>
    </li>
  );
}

function SkeletonList() {
  return (
    <ul className={ROOM_GRID} aria-hidden="true">
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </ul>
  );
}

function EmptyState({ title, children }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-4 py-5 text-center">
      <p className="text-[13px] font-medium text-text">{title}</p>
      <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{children}</p>
    </div>
  );
}

export default function ActiveRooms({
  myRooms = [],
  openRooms = [],
  loading,
  error,
  onRetry,
  onJoin,
  onCopyCode,
  onCopyLink,
  copied,
  currentUser,
  canUseFirestore = true,
  onSignIn,
}) {
  const [joiningId, setJoiningId] = useState('');

  const handleJoin = async (roomId) => {
    if (joiningId) return;
    setJoiningId(roomId);
    try {
      await onJoin(roomId);
    } finally {
      setJoiningId('');
    }
  };

  if (!canUseFirestore) {
    return (
      <div className="rounded-xl border border-dashed border-border px-5 py-7 text-center">
        <span
          aria-hidden="true"
          className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent"
        >
          <Globe2 className="h-4 w-4" />
        </span>
        <p className="mt-2.5 text-sm font-medium text-text">Rooms need a live session</p>
        <p className="mx-auto mt-1 max-w-sm text-[13px] leading-relaxed text-muted">
          You are using PasteJet as an on-device guest. Sign in to join rooms with a code or host
          your own.
        </p>
        {onSignIn && (
          <Button type="button" size="sm" className="mt-3.5" onClick={onSignIn}>
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            Sign in
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="your-rooms-heading">
        <SectionHeading
          id="your-rooms-heading"
          icon={UserRound}
          title="Your rooms"
          description="Rooms you host or joined, newest first."
          meta={
            <RoomCount
              loading={Boolean(loading)}
              loadingLabel="Loading rooms"
              count={error ? 0 : myRooms.length}
            />
          }
        />

        {loading ? (
          <SkeletonList />
        ) : error ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-danger/25 bg-danger/10 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p role="alert" className="flex items-start gap-1.5 text-[13px] text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
            <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : myRooms.length === 0 ? (
          <EmptyState title="No rooms yet">
            Join with a code above, or host a room of your own.
          </EmptyState>
        ) : (
          <ul className={ROOM_GRID}>
            {myRooms.map((room) => {
              const roomId = room.room_id;
              const owner = isRoomOwner(room, currentUser);
              const joining = joiningId === roomId;
              return (
                <li key={roomId} className={ROOM_ITEM}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <RoomIcon room={room} />
                    <RoomMeta room={room} isOwner={owner} />
                  </div>
                  <div className="flex shrink-0 items-center gap-1 self-end sm:self-auto">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleJoin(roomId)}
                      disabled={Boolean(joiningId)}
                    >
                      {joining && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {owner ? 'Open' : 'Join'}
                    </Button>
                    <CopyButtons
                      roomId={roomId}
                      copied={copied}
                      onCopyCode={onCopyCode}
                      onCopyLink={onCopyLink}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="open-rooms-heading">
        <SectionHeading
          id="open-rooms-heading"
          icon={Globe2}
          title="Open rooms"
          description="Public rooms you can join as a guest. Password rooms ask for the password first."
          meta={
            <RoomCount
              loading={Boolean(loading)}
              loadingLabel="Finding open rooms"
              count={error ? 0 : openRooms.length}
            />
          }
        />

        {loading ? (
          <SkeletonList />
        ) : error ? (
          <EmptyState title="Open rooms are unavailable">
            They will appear once the room list loads.
          </EmptyState>
        ) : openRooms.length === 0 ? (
          <EmptyState title="No open rooms right now">
            Join a private room with its code, or host a room of your own.
          </EmptyState>
        ) : (
          <ul className={ROOM_GRID}>
            {openRooms.map((room) => {
              const roomId = room.room_id;
              const joining = joiningId === roomId;
              const needsPassword = isPasswordProtected(room);
              return (
                <li key={roomId} className={ROOM_ITEM}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <RoomIcon room={room} />
                    <RoomMeta room={room} isOwner={false} />
                  </div>
                  <div className="flex shrink-0 items-center gap-1 self-end sm:self-auto">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleJoin(roomId)}
                      disabled={Boolean(joiningId)}
                    >
                      {joining ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : needsPassword ? (
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : null}
                      {needsPassword ? 'Join with password' : 'Join'}
                    </Button>
                    <CopyButtons
                      roomId={roomId}
                      copied={copied}
                      onCopyCode={onCopyCode}
                      onCopyLink={onCopyLink}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
