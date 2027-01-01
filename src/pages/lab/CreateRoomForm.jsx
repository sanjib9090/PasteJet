import React, { useId, useState } from 'react';
import { AlertCircle, Check, Loader2, LogIn, Plus } from 'lucide-react';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { CODELAB_LANGUAGES, DEFAULT_CODELAB_LANGUAGE } from '../../lib/codelab';

const HOST_PERKS = [
  'Host with a room code of your choice',
  'Mute one person or everyone',
  'Remove people and manage room settings',
  'Save and restore code versions',
];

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
      <div className="flex flex-col gap-3.5">
        <p className="text-[13px] leading-relaxed text-muted">
          Sign in to open a room of your own and moderate it.
        </p>
        <ul className="space-y-2">
          {HOST_PERKS.map((perk) => (
            <li key={perk} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>{perk}</span>
            </li>
          ))}
        </ul>
        <Button type="button" className="mt-1 w-full" onClick={onSignIn}>
          <LogIn className="h-4 w-4" aria-hidden="true" />
          Sign in to host
        </Button>
        <p className="text-center text-[12px] leading-relaxed text-muted">
          With a live session, guests can join and host without an account.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
      <p className="text-[13px] leading-relaxed text-muted">
        Start a shared editor with its own room code. No account needed.
      </p>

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
          className="h-10"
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
          className="h-10"
        />
      </div>

      <label htmlFor={privateId} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-2/40 px-3 py-2.5">
        <input
          id={privateId}
          type="checkbox"
          checked={isPrivate}
          onChange={(event) => setIsPrivate(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-accent"
        />
        <span className="min-w-0">
          <span className="block text-[13px] font-medium text-text">Private room</span>
          <span className="block text-[12px] leading-relaxed text-muted">
            Hide it from Open rooms. Anyone with the code or link can still join.
          </span>
        </span>
      </label>

      {error && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <Button type="submit" className="mt-1 w-full" disabled={submitting}>
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Plus className="h-4 w-4" aria-hidden="true" />
        )}
        {submitting ? 'Creating room' : 'Create room'}
      </Button>
    </form>
  );
}
