import React, { useState } from 'react';
import { AlertCircle, History, Loader2, RotateCcw, Save } from 'lucide-react';
import { Modal } from '../../components/ui/modal';
import { Button } from '../../components/ui/button';
import { formatDateTime } from '../../lib/dates';

export default function VersionHistoryModal({
  open,
  onClose,
  versions,
  isOwner,
  onSaveVersion,
  onRestore,
}) {
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState('');
  const [error, setError] = useState('');

  const busy = saving || Boolean(restoringId);

  const handleSave = async () => {
    if (busy) return;
    setSaving(true);
    setError('');
    try {
      await onSaveVersion();
    } catch (saveError) {
      setError(saveError?.message || 'Could not save a version right now. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async (version) => {
    if (busy) return;
    setRestoringId(version.id);
    setError('');
    try {
      await onRestore(version);
    } catch (restoreError) {
      setError(restoreError?.message || 'Could not restore that version. Try again.');
    } finally {
      setRestoringId('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Version history"
      description="Saved snapshots of the room code."
      size="lg"
      footer={
        <>
          {isOwner && (
            <Button onClick={handleSave} disabled={busy}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {saving ? 'Saving version' : 'Save version'}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!isOwner && (
          <p className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-[12px] leading-relaxed text-muted">
            Only the room host can save or restore versions. You can review every saved snapshot
            here.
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

        {versions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
            <History className="mx-auto h-5 w-5 text-subtle" aria-hidden="true" />
            <p className="mt-2 text-[13px] font-medium text-text">No saved versions yet</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              The host can save a snapshot at any time. One is also saved automatically every five
              minutes while the code is not empty.
            </p>
          </div>
        ) : (
          <ul className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
            {versions.map((version) => {
              const restoring = restoringId === version.id;
              const savedBy = version.saved_by_name || version.saved_by || 'the host';
              return (
                <li
                  key={version.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2/50 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-text">
                      {formatDateTime(version.timestamp) || 'Saved version'}
                    </p>
                    <p className="truncate text-[12px] text-muted">
                      Saved by {savedBy}
                      {version.saved_by && version.saved_by_name && version.saved_by.includes('@')
                        ? ` (${version.saved_by})`
                        : ''}
                    </p>
                  </div>
                  {isOwner && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRestore(version)}
                      disabled={busy}
                      className="shrink-0"
                    >
                      {restoring ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {restoring ? 'Restoring' : 'Restore'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
