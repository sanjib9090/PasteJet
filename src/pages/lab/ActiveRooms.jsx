import React, { useState } from 'react';
import { AlertCircle, Check, Copy, Globe2, Link2, Loader2, Lock, RefreshCw } from 'lucide-react';
import { Card } from '../../components/ui/card';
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

function RoomMeta({ room, isOwner }) {
  const roomId = room.room_id;
  const created = formatDate(getRoomCreatedAt(room));
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="truncate text-sm font-medium text-text">{getRoomName(room)}</p>
        <Badge variant="secondary">{getCodeLabLanguageLabel(room.language)}</Badge>
        {isRoomPrivate(room) && (
          <Badge variant="warning">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Private
          </Badge>
        )}
        {isPasswordProtected(room) && (
          <Badge variant="outline">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Password
          </Badge>
        )}
        {isOwner && <Badge variant="outline">Host</Badge>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
        <span className="font-mono tracking-[0.16em]">{roomId}</span>
        {!isOwner && (room.owner_name || room.created_by) && (
          <span>Hosted by {getRoomOwnerName(room) === 'Host' ? room.created_by : getRoomOwnerName(room)}</span>
        )}
        {created && <span>Created {created}</span>}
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
        variant="secondary"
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
        variant="secondary"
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
      <Card className="px-5 py-8 text-center sm:px-6">
        <p className="text-[13px] font-medium text-text">Rooms need a live session</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-muted">
          You are using PasteJet as an on-device guest. Sign in to join rooms with a code or host
          your own.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-text">Your rooms</h2>
            <p className="text-[12px] text-muted">Rooms you host or joined, newest first.</p>
          </div>
          {!loading && !error && myRooms.length > 0 && (
            <span className="text-[12px] text-muted">
              {myRooms.length === 1 ? '1 room' : `${myRooms.length} rooms`}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-[13px] text-muted sm:px-6">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading rooms
          </div>
        ) : error ? (
          <div className="px-5 py-8 sm:px-6">
            <div className="flex flex-col items-start gap-3 rounded-lg border border-danger/25 bg-danger/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p role="alert" className="flex items-start gap-1.5 text-[13px] text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
              <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          </div>
        ) : myRooms.length === 0 ? (
          <div className="px-5 py-10 text-center sm:px-6">
            <p className="text-[13px] font-medium text-text">No rooms yet</p>
            <p className="mt-1 text-[13px] text-muted">
              Join with a code above, or sign in to host your own room.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {myRooms.map((room) => {
              const roomId = room.room_id;
              const owner = isRoomOwner(room, currentUser);
              const joining = joiningId === roomId;
              return (
                <li
                  key={roomId}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <RoomMeta room={room} isOwner={owner} />
                  <div className="flex shrink-0 items-center gap-2">
                    <Button size="sm" onClick={() => handleJoin(roomId)} disabled={Boolean(joiningId)}>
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
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent">
              <Globe2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-text">Open rooms</h2>
              <p className="text-[12px] text-muted">
                Public rooms you can join as a guest. Password rooms ask for the password first.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-[13px] text-muted sm:px-6">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Finding open rooms
          </div>
        ) : error ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted sm:px-6">
            Open rooms will appear once the list loads.
          </div>
        ) : openRooms.length === 0 ? (
          <div className="px-5 py-10 text-center sm:px-6">
            <p className="text-[13px] font-medium text-text">No open rooms right now</p>
            <p className="mt-1 text-[13px] text-muted">
              Join a private room with its code, or start one of your own.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {openRooms.map((room) => {
              const roomId = room.room_id;
              const joining = joiningId === roomId;
              const needsPassword = isPasswordProtected(room);
              return (
                <li
                  key={roomId}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <RoomMeta room={room} isOwner={false} />
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant={needsPassword ? 'secondary' : 'default'}
                      onClick={() => handleJoin(roomId)}
                      disabled={Boolean(joiningId)}
                    >
                      {joining ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : needsPassword ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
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
      </Card>
    </div>
  );
}
