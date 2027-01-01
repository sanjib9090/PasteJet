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
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { getCodeLabLanguageLabel, getRoomName, isRoomPrivate } from '../../lib/codelab';
import { cn } from '../../lib/utils';
import AudioControls from './AudioControls';

function initialFor(name) {
  const trimmed = String(name || '').trim();
  return (trimmed[0] || 'G').toUpperCase();
}

function AvatarStack({ participants = [], active, onClick }) {
  if (participants.length === 0) return null;
  const ordered = [...participants].sort((a, b) => {
    const aOwner = a.role === 'owner' ? 0 : 1;
    const bOwner = b.role === 'owner' ? 0 : 1;
    return aOwner - bOwner;
  });
  const shown = ordered.slice(0, 3);
  const extra = participants.length - shown.length;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open people, ${participants.length} in room`}
      title="Open people"
      className={cn(
        'flex shrink-0 items-center rounded-full p-0.5 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        active && 'bg-surface-2 ring-1 ring-accent/30',
      )}
    >
      {shown.map((person) => (
        <span
          key={person.uid}
          aria-hidden="true"
          className={cn(
            '-ml-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface text-[11px] font-semibold first:ml-0',
            person.role === 'owner' ? 'bg-accent-soft text-accent' : 'bg-surface-3 text-text',
          )}
        >
          {initialFor(person.displayName)}
        </span>
      ))}
      {extra > 0 && (
        <span
          aria-hidden="true"
          className="-ml-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-surface-3 text-[10px] font-semibold text-muted"
        >
          +{extra}
        </span>
      )}
    </button>
  );
}

export default function Header({
  room,
  isOwner,
  isGuest = false,
  participants = [],
  copied,
  onCopyCode,
  onCopyLink,
  onLeave,
  activeTab = 'chat',
  onOpenSidebarTab,
  sidebarOpen = true,
  chatButtonRef,
  unreadCount = 0,
  soundEnabled = true,
  onToggleSound,
  audio,
  onOpenHistory,
  onOpenSettings,
}) {
  const codeCopied = copied === `code:${room.room_id}`;
  const linkCopied = copied === `link:${room.room_id}`;
  const roomName = getRoomName(room);
  const isPrivate = isRoomPrivate(room);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-text">{roomName}</h1>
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

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
            <button
              type="button"
              onClick={onCopyCode}
              title="Copy room code"
              className="group inline-flex items-center gap-1.5 rounded-md transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <span>Room code</span>
              <code className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] tracking-[0.18em] text-text">
                {room.room_id}
              </code>
              {codeCopied ? (
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100" aria-hidden="true" />
              )}
              <span className="sr-only">{codeCopied ? 'Room code copied' : 'Copy room code'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <AvatarStack
            participants={participants}
            active={sidebarOpen && activeTab === 'people'}
            onClick={() => onOpenSidebarTab?.('people')}
          />

          <AudioControls audio={audio} />

          <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-border sm:inline-block" />

          <Button
            variant="secondary"
            size="sm"
            onClick={onCopyLink}
            aria-label="Copy room link"
            title="Copy room link"
          >
            {linkCopied ? (
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden xl:inline">{linkCopied ? 'Link copied' : 'Share'}</span>
          </Button>

          <Button
            ref={chatButtonRef}
            variant={sidebarOpen && activeTab === 'chat' ? 'secondary' : 'ghost'}
            size="icon-sm"
            className="relative"
            onClick={() => onOpenSidebarTab?.('chat')}
            aria-label={unreadCount > 0 ? `Open chat, ${unreadCount} unread` : 'Open chat'}
            aria-pressed={sidebarOpen && activeTab === 'chat'}
            title="Chat"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-accent-fg"
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Turn sound cues off' : 'Turn sound cues on'}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Sound cues on' : 'Sound cues off'}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onOpenHistory}
            aria-label="Version history"
            title="Version history"
          >
            <History className="h-4 w-4" aria-hidden="true" />
          </Button>

          {isOwner && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onOpenSettings}
              aria-label="Room settings"
              title="Room settings"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}

          <Button variant="secondary" size="sm" onClick={onLeave}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Leave
          </Button>
        </div>
      </div>
    </Card>
  );
}
