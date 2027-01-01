import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, MessageSquare, Send } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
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

export default function Chat({ messages, currentEmail, onSend }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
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
    <Card>
      <CardHeader className="flex-row items-center gap-2 space-y-0 p-4 pb-3 sm:p-4 sm:pb-3">
        <MessageSquare className="h-4 w-4 text-accent" aria-hidden="true" />
        <CardTitle className="text-sm">Chat</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-4 sm:pt-0">
        <div
          className="flex max-h-64 min-h-[140px] flex-col gap-2.5 overflow-y-auto pr-1"
          role="log"
          aria-live="polite"
          aria-label="Room chat messages"
        >
          {messages.length === 0 ? (
            <p className="my-auto text-center text-[13px] text-muted">
              No messages yet. Say hello.
            </p>
          ) : (
            messages.map((item) => {
              const own = item.sender === currentEmail;
              return (
                <div
                  key={item.id}
                  className={cn('flex flex-col gap-0.5', own ? 'items-end' : 'items-start')}
                >
                  {!own && (
                    <span className="px-1 text-[11px] text-muted">
                      {item.displayName || item.sender}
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
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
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
            className="shrink-0"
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
      </CardContent>
    </Card>
  );
}
