import React from 'react';
import { MessageSquare, Users, X } from 'lucide-react';
import { Card } from '../../components/ui/card';
import { cn } from '../../lib/utils';
import Chat from './Chat';
import PeopleList from './PeopleList';

const TAB_CLASSES =
  'relative inline-flex h-11 items-center gap-1.5 rounded-t-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

export default function RoomSidebar({
  activeTab = 'chat',
  onTabChange,
  onClose,
  unreadCount = 0,
  peopleCount = 0,
  chatProps = {},
  peopleProps = {},
  className,
}) {
  const showChat = activeTab !== 'people';

  return (
    <Card className={cn('flex min-h-0 flex-col overflow-hidden', className)}>
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2">
        <div role="tablist" aria-label="Room panels" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            id="room-tab-chat"
            aria-selected={showChat}
            aria-controls="room-panel-chat"
            onClick={() => onTabChange?.('chat')}
            className={cn(TAB_CLASSES, showChat ? 'text-text' : 'text-muted hover:text-text')}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Chat
            {unreadCount > 0 && (
              <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-accent-fg">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
            {showChat && (
              <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            id="room-tab-people"
            aria-selected={!showChat}
            aria-controls="room-panel-people"
            onClick={() => onTabChange?.('people')}
            className={cn(TAB_CLASSES, !showChat ? 'text-text' : 'text-muted hover:text-text')}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            People
            <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-md border border-border bg-surface-2 px-1 text-[10px] font-medium leading-none text-muted">
              {peopleCount}
            </span>
            {!showChat && (
              <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
            )}
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide chat and people panel"
            title="Hide panel"
            className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {showChat ? (
        <div
          id="room-panel-chat"
          role="tabpanel"
          aria-labelledby="room-tab-chat"
          className="flex min-h-0 flex-1 flex-col"
        >
          <Chat {...chatProps} />
        </div>
      ) : (
        <div
          id="room-panel-people"
          role="tabpanel"
          aria-labelledby="room-tab-people"
          className="flex min-h-0 flex-1 flex-col"
        >
          <PeopleList {...peopleProps} />
        </div>
      )}
    </Card>
  );
}
