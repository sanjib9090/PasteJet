import React, { useId, useState } from 'react';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/modal';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { Select } from '../../components/ui/select';
import { isPasswordProtected } from '../../lib/passwords';
import {
  CODELAB_LANGUAGES,
  DEFAULT_CODELAB_LANGUAGE,
  getRoomName,
  isRoomPrivate,
} from '../../lib/codelab';

export default function RoomSettingsModal({ open, onClose, room, onSave, onDelete }) {
  const nameId = useId();
  const languageId = useId();
  const privateId = useId();
  const passwordId = useId();
  const removePasswordId = useId();
  const formId = useId();

  const [name, setName] = useState(() => getRoomName(room));
  const [language, setLanguage] = useState(() => room?.language || DEFAULT_CODELAB_LANGUAGE);
  const [isPrivate, setIsPrivate] = useState(() => isRoomPrivate(room));
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const hasPassword = isPasswordProtected(room);
  const busy = saving || deleting;

  const handleSave = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setSaveError('Give the room a name.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await onSave({
        name: name.trim(),
        language,
        isPrivate,
        password,
        removePassword: hasPassword && removePassword,
      });
      onClose();
    } catch (error) {
      setSaveError(error?.message || 'Could not save room settings. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (busy) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(error?.message || 'Could not end the room. Try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Room settings"
      description={getRoomName(room)}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={busy}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <form id={formId} onSubmit={handleSave} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Room name</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (saveError) setSaveError('');
              }}
              placeholder="Design review"
              maxLength={80}
              autoComplete="off"
              disabled={busy}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={languageId}>Language</Label>
            <Select
              id={languageId}
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              disabled={busy}
              className="h-10"
            >
              {CODELAB_LANGUAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
            <p className="text-[12px] leading-relaxed text-muted">
              Everyone in the room sees the new language right away.
            </p>
          </div>

          <label htmlFor={privateId} className="flex cursor-pointer items-start gap-2.5">
            <input
              id={privateId}
              type="checkbox"
              checked={isPrivate}
              onChange={(event) => setIsPrivate(event.target.checked)}
              disabled={busy}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-accent disabled:cursor-not-allowed"
            />
            <span>
              <span className="block text-[13px] font-medium text-text">Private room</span>
              <span className="block text-[12px] leading-relaxed text-muted">
                Hide the room from the Open rooms list. People still join with the room code or link.
              </span>
            </span>
          </label>

          <div className="space-y-1.5">
            <Label htmlFor={passwordId}>Room password</Label>
            <Input
              id={passwordId}
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (event.target.value) setRemovePassword(false);
              }}
              placeholder={hasPassword ? 'Leave blank to keep the current password' : 'Add a password'}
              autoComplete="new-password"
              maxLength={128}
              disabled={busy || (hasPassword && removePassword)}
            />
            {hasPassword && (
              <label htmlFor={removePasswordId} className="mt-1 flex cursor-pointer items-center gap-2 text-[12px] text-muted">
                <input
                  id={removePasswordId}
                  type="checkbox"
                  checked={removePassword}
                  onChange={(event) => {
                    setRemovePassword(event.target.checked);
                    if (event.target.checked) setPassword('');
                  }}
                  disabled={busy}
                  className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-border accent-accent disabled:cursor-not-allowed"
                />
                Remove the current password
              </label>
            )}
            <p className="text-[12px] leading-relaxed text-muted">
              {hasPassword
                ? 'Enter a new password to replace the current one. People who already joined stay in.'
                : 'When set, people who are not in the room yet must enter it the first time they join.'}
            </p>
          </div>

          {saveError && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {saveError}
            </p>
          )}
        </form>

        <div className="rounded-lg border border-danger/25 bg-danger/5 p-4">
          <h3 className="text-[13px] font-semibold text-text">End room</h3>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Ending the room disconnects everyone and closes it for good. This cannot be undone.
          </p>

          {deleteError && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {deleteError}
            </p>
          )}

          {confirmingDelete ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="danger" size="sm" onClick={handleDelete} disabled={busy}>
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {deleting ? 'Ending room' : 'Yes, end room'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConfirmingDelete(false);
                  setDeleteError('');
                }}
                disabled={busy}
              >
                Keep room
              </Button>
            </div>
          ) : (
            <Button
              variant="destructive"
              size="sm"
              className="mt-3"
              onClick={() => {
                setDeleteError('');
                setConfirmingDelete(true);
              }}
              disabled={busy}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              End room
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
