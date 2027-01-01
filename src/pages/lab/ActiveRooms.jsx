import React, { useState } from 'react';
import { AlertCircle, Check, Copy, Link2, Loader2, Lock, RefreshCw } from 'lucide-react';
import { Card } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { formatDate } from '../../lib/dates';
import { getCodeLabLanguageLabel, getRoomCreatedAt, getRoomName, isRoomPrivate } from '../../lib/codelab';

export default function ActiveRooms({
  rooms,
  loading,
  error,
  onRetry,
  onJoin,
  onCopyCode,
  onCopyLink,
  copied,
  currentEmail,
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

  const countLabel = rooms.length === 1 ? '1 room' : `${rooms.length} rooms`;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-text">Your rooms</h2>
          <p className="text-[12px] text-muted">Rooms you own or joined, newest first.</p>
        </div>
        {!loading && !error && rooms.length > 0 && (
          <span className="text-[12px] text-muted">{countLabel}</span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 px-5 py-10 text-[13px] text-muted sm:px-6">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your rooms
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
      ) : rooms.length === 0 ? (
        <div className="px-5 py-10 text-center sm:px-6">
          <p className="text-[13px] font-medium text-text">No rooms yet</p>
          <p className="mt-1 text-[13px] text-muted">Create one or join with a code above.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {rooms.map((room) => {
            const roomId = room.room_id;
            const isOwner = room.created_by === currentEmail;
            const isPrivate = isRoomPrivate(room);
            const created = formatDate(getRoomCreatedAt(room));
            const codeCopied = copied === `code:${roomId}`;
            const linkCopied = copied === `link:${roomId}`;
            const joining = joiningId === roomId;

            return (
              <li
                key={roomId}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-text">{getRoomName(room)}</p>
                    <Badge variant="secondary">{getCodeLabLanguageLabel(room.language)}</Badge>
                    {isPrivate && (
                      <Badge variant="warning">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Private
                      </Badge>
                    )}
                    {isOwner && <Badge variant="outline">Owner</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                    <span className="font-mono tracking-[0.16em]">{roomId}</span>
                    {created && <span>Created {created}</span>}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" onClick={() => handleJoin(roomId)} disabled={Boolean(joiningId)}>
                    {joining && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    Join
                  </Button>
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
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
