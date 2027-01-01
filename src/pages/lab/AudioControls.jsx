import React from 'react';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { formatCallDuration } from '../../hooks/useRoomAudio';
import { cn } from '../../lib/utils';

/**
 * Compact audio controls for the workspace toolbar. Starting audio joins the
 * room call, the mic button toggles mute unless the host muted this person,
 * and the end button leaves the call without leaving the room.
 */
export default function AudioControls({ audio }) {
  if (!audio) return null;

  if (!audio.isAudioActive) {
    return (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => audio.startAudio()}
        aria-label="Start audio"
        title="Start audio"
      >
        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Audio</span>
      </Button>
    );
  }

  const silent = audio.forcedMuted || audio.isMuted;
  const muteLabel = audio.forcedMuted
    ? 'Muted by host'
    : audio.isMuted
      ? 'Unmute microphone'
      : 'Mute microphone';

  return (
    <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-2 p-0.5">
      <span
        className="inline-flex h-7 items-center gap-1.5 px-2 font-mono text-[11px] tabular-nums text-muted"
        title="Time in audio"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
        {formatCallDuration(audio.callDuration)}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn('h-7 w-7', silent && 'text-warning hover:text-warning')}
        onClick={() => audio.toggleMute()}
        disabled={audio.forcedMuted}
        aria-label={muteLabel}
        title={muteLabel}
        aria-pressed={silent}
      >
        {silent ? (
          <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </Button>
      <Button
        variant="destructive"
        size="icon-sm"
        className="h-7 w-7"
        onClick={() => audio.stopAudio()}
        aria-label="End audio"
        title="End audio"
      >
        <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}
