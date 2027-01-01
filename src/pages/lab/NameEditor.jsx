import React, { useId, useState } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { cleanGuestName } from '../../lib/codelab';
import { cn } from '../../lib/utils';

/**
 * Inline display name editor for guests. The parent decides when to show it
 * and closes it after `onSave` resolves, so errors stay visible in place.
 */
export default function NameEditor({
  initialName = '',
  onSave,
  onCancel,
  saveLabel = 'Save name',
  cancelLabel = 'Cancel',
  className,
}) {
  const inputId = useId();
  const [name, setName] = useState(initialName || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    let clean;
    try {
      clean = cleanGuestName(name);
    } catch (validationError) {
      setError(validationError?.message || 'Enter a name with at least 2 characters.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave(clean);
    } catch (saveError) {
      setError(saveError?.message || 'Could not save your name right now. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className={cn('space-y-1.5', className)}>
      <div className="flex items-center gap-1.5">
        <label htmlFor={inputId} className="sr-only">
          Display name
        </label>
        <Input
          id={inputId}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError('');
          }}
          placeholder="Your name"
          maxLength={24}
          autoComplete="off"
          autoFocus
          disabled={saving}
          className="h-8 min-w-0 flex-1 px-2.5 text-[13px]"
        />
        <Button
          type="submit"
          size="icon-sm"
          disabled={saving || !name.trim()}
          aria-label={saveLabel}
          title={saveLabel}
          className="h-8 w-8 shrink-0"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onCancel}
            disabled={saving}
            aria-label={cancelLabel}
            title={cancelLabel}
            className="h-8 w-8 shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-[11.5px] leading-snug text-danger">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </form>
  );
}
