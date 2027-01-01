import React from 'react';
import {
  Check,
  Copy,
  History,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Settings,
  Users,
} from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { getCodeLabLanguageLabel, getRoomName, isRoomPrivate } from '../../lib/codelab';

export default function Header({
  room,
  isOwner,
  isGuest = false,
  copied,
  onCopyCode,
  onCopyLink,
  onLeave,
  showChat,
  onToggleChat,
  onOpenHistory,
  onOpenPeople,
  peopleCount = 0,
  onOpenSettings,
}) {
  const codeCopied = copied === `code:${room.room_id}`;
  const linkCopied = copied === `link:${room.room_id}`;
  const roomName = getRoomName(room);
  const isPrivate = isRoomPrivate(room);

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-semibold tracking-tight text-text">{roomName}</h1>
              <Badge variant="secondary">{getCodeLabLanguageLabel(room.language)}</Badge>
              {isPrivate && (
                <Badge variant="warning">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Private
                </Badge>
              )}
              {isOwner && <Badge variant="outline">Host</Badge>}
              {isGuest && <Badge variant="outline">Guest</Badge>}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span>Room code</span>
              <code className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs tracking-[0.18em] text-text">
                {room.room_id}
              </code>
              <Button variant="ghost" size="sm" onClick={onCopyCode} aria-label="Copy room code">
                {codeCopied ? (
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {codeCopied ? 'Copied' : 'Copy code'}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onCopyLink}>
              {linkCopied ? (
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {linkCopied ? 'Copied' : 'Copy link'}
            </Button>
            <Button
              variant={showChat ? 'default' : 'secondary'}
              size="sm"
              onClick={onToggleChat}
              aria-pressed={showChat}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Chat
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenHistory}>
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              History
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenPeople}>
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              People{peopleCount > 0 ? ` (${peopleCount})` : ''}
            </Button>
            {isOwner && (
              <Button variant="secondary" size="sm" onClick={onOpenSettings}>
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Settings
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onLeave}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Leave
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
