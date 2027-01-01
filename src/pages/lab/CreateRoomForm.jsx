import React, { useId, useState } from 'react';
import { AlertCircle, Loader2, Plus } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { CODELAB_LANGUAGES, DEFAULT_CODELAB_LANGUAGE } from '../../lib/codelab';

export default function CreateRoomForm({ onCreate }) {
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
    if (submitting) return;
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
        password: isPrivate ? password : '',
      });
    } catch (createError) {
      setError(createError?.message || 'Could not create the room. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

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
                  Keep it off the room list. People join with the code, a password, or an invite from you.
                </span>
              </span>
            </label>

            {isPrivate && (
              <div className="space-y-1.5 pl-6">
                <Label htmlFor={passwordId}>Room password (optional)</Label>
                <Input
                  id={passwordId}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Leave blank for invite only"
                  autoComplete="new-password"
                  maxLength={128}
                />
                <p className="text-[12px] leading-relaxed text-muted">
                  Leave blank to let only people you add as members in.
                </p>
              </div>
            )}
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
