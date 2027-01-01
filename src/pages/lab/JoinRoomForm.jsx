import React, { useId, useState } from 'react';
import { AlertCircle, ArrowRight, Info, Loader2, LogIn } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { isCompleteCode, normalizeCode } from '../../lib/codes';

export default function JoinRoomForm({
  onJoin,
  initialCode = '',
  hint = '',
  disabled = false,
  onSignIn,
}) {
  const codeId = useId();
  const passwordId = useId();

  const [code, setCode] = useState(normalizeCode(initialCode));
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || disabled) return;
    if (!isCompleteCode(code)) {
      setError('Enter the six-character room code.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onJoin(code, password);
    } catch (joinError) {
      setError(joinError?.message || 'Could not join that room. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="flex h-full flex-col border-t-2 border-t-accent">
      <CardHeader className="flex-row items-start gap-3 space-y-0 p-5 pb-4 sm:p-6 sm:pb-4">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent-soft text-accent">
          <LogIn className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <CardTitle className="text-base">Join a room</CardTitle>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Have a room code? Jump in as a guest to edit, chat and talk. No account needed.
          </p>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-5 pt-0 sm:p-6 sm:pt-0">
        <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4">
          {disabled && (
            <div className="rounded-lg border border-border bg-surface-2/60 px-3 py-2.5">
              <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  Live rooms are unavailable in an on-device guest session. Sign in to join rooms
                  from this browser.
                </span>
              </p>
              {onSignIn && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-2.5"
                  onClick={onSignIn}
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign in
                </Button>
              )}
            </div>
          )}

          {hint && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-[12px] leading-relaxed text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>{hint}</span>
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor={codeId}>Room code</Label>
            <Input
              id={codeId}
              value={code}
              onChange={(event) => {
                setCode(normalizeCode(event.target.value));
                if (error) setError('');
              }}
              placeholder="ABC123"
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={disabled}
              className="h-11 font-mono text-[15px] uppercase tracking-[0.28em] placeholder:text-[15px] placeholder:tracking-[0.28em] placeholder:text-subtle"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={passwordId}>Password (optional)</Label>
            <Input
              id={passwordId}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Only if the room has one"
              autoComplete="off"
              maxLength={128}
              disabled={disabled}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <Button
            type="submit"
            className="mt-auto h-11 w-full"
            disabled={disabled || submitting || !isCompleteCode(code)}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? 'Joining room' : 'Join room'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
