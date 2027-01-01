/**
 * Tiny synthesized sound cues for CodeLab. Everything is generated with the
 * Web Audio API, so there are no audio files to download and nothing plays
 * when the visitor has muted sounds.
 */
const STORAGE_KEY = 'pastejet.codelab.sound.v1';

let audioContext = null;
let gestureBound = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioContext) {
    try {
      audioContext = new AudioCtor();
    } catch {
      return null;
    }
  }
  return audioContext;
}

export function readSoundEnabled() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'off') return false;
    if (stored === 'on') return true;
  } catch {
    /* storage can be unavailable in private mode */
  }
  return true;
}

export function writeSoundEnabled(enabled) {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    /* storage can be unavailable in private mode */
  }
}

/**
 * Creates or resumes the audio context. Browsers only let audio start after a
 * user gesture, so this is safe to call from click handlers and once per room.
 */
export function unlockSounds() {
  const context = getAudioContext();
  if (!context) return;

  if (context.state === 'suspended') {
    context.resume().catch(() => {});
  }

  if (!gestureBound && typeof window !== 'undefined') {
    gestureBound = true;
    const resume = () => {
      if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', resume, { passive: true, once: true });
    window.addEventListener('keydown', resume, { passive: true, once: true });
  }
}

function playTone(context, { frequency, endFrequency, offset, duration, type, volume }) {
  const startAt = context.currentTime + 0.01 + (offset || 0);
  const endAt = startAt + duration;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = type || 'sine';
  oscillator.frequency.setValueAtTime(frequency, startAt);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, endAt);
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(endAt + 0.03);
  oscillator.onended = () => {
    try {
      oscillator.disconnect();
      gain.disconnect();
    } catch {
      /* node already released */
    }
  };
}

const CUES = {
  join: [
    { frequency: 523.25, offset: 0, duration: 0.12, type: 'triangle', volume: 0.05 },
    { frequency: 783.99, offset: 0.09, duration: 0.17, type: 'triangle', volume: 0.05 },
  ],
  leave: [
    { frequency: 659.25, offset: 0, duration: 0.11, type: 'triangle', volume: 0.045 },
    { frequency: 440, offset: 0.085, duration: 0.18, type: 'triangle', volume: 0.045 },
  ],
  message: [
    { frequency: 880, endFrequency: 660, offset: 0, duration: 0.11, type: 'sine', volume: 0.05 },
  ],
};

export function playSound(name) {
  const cue = CUES[name];
  if (!cue) return;
  const context = getAudioContext();
  if (!context) return;

  const start = () => {
    if (context.state !== 'running') return;
    cue.forEach((tone) => playTone(context, tone));
  };

  if (context.state === 'suspended') {
    context.resume().then(start).catch(() => {});
  } else {
    start();
  }
}
