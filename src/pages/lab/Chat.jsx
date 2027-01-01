import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Send } from 'lucide-react';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { toDate } from '../../lib/dates';
import { cn } from '../../lib/utils';

function formatMessageTime(value) {
  const date = toDate(value);
  if (!date) return '';
  try {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function Chat({ messages, currentUid, onSend }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const text = message.trim();
    if (!text || sending) return;

    setSending(true);
    setError('');
    try {
      await onSend(text);
      setMessage('');
    } catch (sendError) {
      setError(sendError?.message || 'Could not send that message. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
        role="log"
        aria-live="polite"
        aria-label="Room chat messages"
      >
        {messages.length === 0 ? (
          <div className="my-auto text-center">
            <p className="text-[13px] font-medium text-text">No messages yet</p>
            <p className="mt-1 text-[12px] text-muted">Say hello to everyone in the room.</p>
          </div>
        ) : (
          messages.map((item) => {
            const own = item.sender === currentUid;
            return (
              <div
                key={item.id}
                className={cn('flex flex-col gap-1', own ? 'items-end' : 'items-start')}
              >
                {!own && (
                  <span className="px-1 text-[11px] font-medium text-muted">
                    {item.displayName || 'Guest'}
                  </span>
                )}
                <div
                  className={cn(
                    'max-w-[88%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-[13px] leading-relaxed',
                    own
                      ? 'rounded-br-sm bg-accent text-accent-fg'
                      : 'rounded-bl-sm border border-border bg-surface-2 text-text',
                  )}
                >
                  {item.content}
                </div>
                <span className="px-1 text-[10px] text-subtle">
                  {formatMessageTime(item.timestamp)}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-surface-2/30 p-3">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <Input
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (error) setError('');
            }}
            placeholder="Write a message"
            aria-label="Message"
            maxLength={1000}
            disabled={sending}
            className="h-9"
          />
          <Button
            type="submit"
            size="icon"
            disabled={sending || !message.trim()}
            aria-label="Send message"
            className="h-9 w-9 shrink-0"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>

        {error && (
          <p role="alert" className="mt-2 flex items-start gap-1.5 text-[12px] text-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
