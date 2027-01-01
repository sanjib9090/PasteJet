import React, { useId, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, UserMinus, UserPlus } from 'lucide-react';
import { Modal } from '../../components/ui/modal';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ManageMembersModal({
  open,
  onClose,
  members,
  currentEmail,
  isOwner,
  onAddMember,
  onRemoveMember,
}) {
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const sortedMembers = [...members].sort((a, b) => {
    if (a.email === currentEmail) return -1;
    if (b.email === currentEmail) return 1;
    return (a.email || '').localeCompare(b.email || '');
  });

  const handleAdd = async (event) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError('Enter a valid email address.');
      setNotice('');
      return;
    }

    setBusy('add');
    setError('');
    setNotice('');
    try {
      await onAddMember(trimmed);
      setEmail('');
      setNotice(`Added ${trimmed} to the room.`);
    } catch (addError) {
      setError(addError?.message || 'Could not add that member right now.');
    } finally {
      setBusy('');
    }
  };

  const handleRemove = async (memberEmail) => {
    if (busy) return;
    setBusy(memberEmail);
    setError('');
    setNotice('');
    try {
      await onRemoveMember(memberEmail);
      setNotice(`Removed ${memberEmail}.`);
    } catch (removeError) {
      setError(removeError?.message || 'Could not remove that member. Try again.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Members"
      description="People who can open this room without a password."
      size="md"
      footer={
        <Button variant="secondary" onClick={onClose} disabled={Boolean(busy)}>
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        {isOwner ? (
          <form onSubmit={handleAdd} noValidate className="space-y-2">
            <Label htmlFor={emailId}>Add a member by email</Label>
            <div className="flex items-center gap-2">
              <Input
                id={emailId}
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError('');
                }}
                placeholder="teammate@example.com"
                autoComplete="off"
                maxLength={254}
                disabled={Boolean(busy)}
              />
              <Button type="submit" disabled={Boolean(busy) || !email.trim()} className="shrink-0">
                {busy === 'add' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                )}
                Add
              </Button>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">
              They need to sign in with this email address and enter the room code.
            </p>
          </form>
        ) : (
          <p className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-[12px] leading-relaxed text-muted">
            Only the room owner can add or remove members.
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="flex items-start gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-[12px] leading-relaxed text-danger"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="flex items-start gap-1.5 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-[12px] leading-relaxed text-success"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}

        <div className="space-y-2">
          <p className="text-[12px] font-medium text-muted">
            {sortedMembers.length === 1 ? '1 member' : `${sortedMembers.length} members`}
          </p>
          {sortedMembers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[13px] text-muted">
              No members yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {sortedMembers.map((member) => {
                const memberEmail = member.email;
                const isSelf = memberEmail === currentEmail;
                const isRemoving = busy === memberEmail;
                const isOwnerMember = member.role === 'owner' || member.role === 'admin' || memberEmail === member.created_by;
                return (
                  <li
                    key={memberEmail}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2/50 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-[12px] font-semibold text-muted">
                        {(memberEmail || '?').slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-text">
                          {memberEmail}
                          {isSelf && <span className="ml-1.5 text-[11px] font-normal text-muted">(you)</span>}
                        </p>
                        <Badge variant={isOwnerMember ? 'default' : 'secondary'} className="mt-1">
                          {isOwnerMember ? 'Owner' : 'Member'}
                        </Badge>
                      </div>
                    </div>

                    {isOwner && !isSelf && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemove(memberEmail)}
                        disabled={Boolean(busy)}
                        aria-label={`Remove ${memberEmail}`}
                      >
                        {isRemoving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Remove
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
