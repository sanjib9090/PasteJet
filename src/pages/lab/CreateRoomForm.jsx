import React, { useId, useState } from 'react';
import { AlertCircle, Loader2, LogIn, Plus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { CODELAB_LANGUAGES, DEFAULT_CODELAB_LANGUAGE } from '../../lib/codelab';

export default function CreateRoomForm({ onCreate, canCreate = true, onSignIn }) {
  const nameId = useId();
  const languageId = useId();
  const privateId = useId();
  const passwordId = useId();

  const [name, setName] = useState('');
  const [language, setLanguage] = useState(DEFAULT_CODELAB_LANGUAGE);
  const [isPrivate, setIsPrivate] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || !canCreate) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Give the room a name.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onCreate({
        name: trimmedName,
        language,
        isPrivate,
        password,
      });
    } catch (createError) {
      setError(createError?.message || 'Could not create the room. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!canCreate) {
    return (
      <Card>
        <CardHeader className="p-5 pb-4 sm:p-6 sm:pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
            Host a room
          </CardTitle>
          <p className="text-[13px] text-muted">Sign in to open a room of your own and moderate it.</p>
        </CardHeader>
        <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0">
          <p className="text-[13px] leading-relaxed text-muted">
            Guests can join any room with a code, edit code, chat and talk. Hosting adds a room
            code of your choice, mute and remove tools, room settings and saved versions.
          </p>
          <Button type="button" className="mt-4 w-full" onClick={onSignIn}>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in to host
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="p-5 pb-4 sm:p-6 sm:pb-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
          Create a room
        </CardTitle>
        <p className="text-[13px] text-muted">Start a shared editor with its own room code.</p>
      </CardHeader>
      <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Room name</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError('');
              }}
              placeholder="Design review"
              maxLength={80}
              autoComplete="off"
              aria-invalid={error && !name.trim() ? true : undefined}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={languageId}>Language</Label>
            <Select
              id={languageId}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="h-10"
            >
              {CODELAB_LANGUAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <label htmlFor={privateId} className="flex cursor-pointer items-start gap-2.5">
              <input
                id={privateId}
                type="checkbox"
                checked={isPrivate}
                onChange={(event) => setIsPrivate(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-accent"
              />
              <span>
                <span className="block text-[13px] font-medium text-text">Private room</span>
                <span className="block text-[12px] leading-relaxed text-muted">
                  Keep it out of the Open rooms list. Anyone with the code or link can still join.
                </span>
              </span>
            </label>

            <div className="space-y-1.5">
              <Label htmlFor={passwordId}>Room password (optional)</Label>
              <Input
                id={passwordId}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Leave blank for no password"
                autoComplete="new-password"
                maxLength={128}
              />
              <p className="text-[12px] leading-relaxed text-muted">
                When set, people need it the first time they join with the room code.
              </p>
            </div>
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

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? 'Creating room' : 'Create room'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
