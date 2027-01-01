/**
 * Shared helpers for the six-character room and clipboard codes.
 * The alphabet leaves out characters that are easy to confuse when read
 * aloud or copied by hand (I, O, 0, 1).
 */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

const CODE_PATTERN = /^[A-Z0-9]{6}$/;

/** Generates a random code using crypto bytes when available. */
export function generateCode() {
  const bytes = new Uint8Array(CODE_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

/** Uppercases user input and keeps only the first six letters or digits. */
export function normalizeCode(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

/** True when the value looks like a complete six-character code. */
export function isCompleteCode(value) {
  return CODE_PATTERN.test(String(value ?? '').trim().toUpperCase());
}
