/**
 * Languages offered by CodeLab. `version` is the runtime version sent to the
 * execution runner; languages without one can be edited but not executed
 * remotely.
 */
export const CODELAB_LANGUAGES = [
  { value: 'javascript', label: 'JavaScript', version: '18.15.0', filename: 'main.js' },
  { value: 'python', label: 'Python', version: '3.10.0', filename: 'main.py' },
  { value: 'java', label: 'Java', version: '15.0.2', filename: 'Main.java' },
  { value: 'cpp', label: 'C++', version: '10.2.0', filename: 'main.cpp' },
  { value: 'html', label: 'HTML', version: null, filename: 'index.html' },
  { value: 'css', label: 'CSS', version: null, filename: 'styles.css' },
  { value: 'typescript', label: 'TypeScript', version: '5.0.3', filename: 'main.ts' },
  { value: 'csharp', label: 'C#', version: '5.0.201', filename: 'Program.cs' },
  { value: 'go', label: 'Go', version: '1.16.2', filename: 'main.go' },
  { value: 'ruby', label: 'Ruby', version: '3.0.1', filename: 'main.rb' },
  { value: 'php', label: 'PHP', version: '8.0.3', filename: 'main.php' },
  { value: 'swift', label: 'Swift', version: '5.3.3', filename: 'main.swift' },
  { value: 'kotlin', label: 'Kotlin', version: '1.8.20', filename: 'main.kt' },
  { value: 'rust', label: 'Rust', version: '1.68.2', filename: 'main.rs' },
  { value: 'sql', label: 'SQL (SQLite)', version: '3.45.1', filename: 'query.sql' },
  { value: 'bash', label: 'Bash', version: '5.2.0', filename: 'script.sh' },
  { value: 'perl', label: 'Perl', version: '5.36.0', filename: 'script.pl' },
  { value: 'lua', label: 'Lua', version: '5.4.4', filename: 'main.lua' },
  { value: 'haskell', label: 'Haskell', version: '9.0.1', filename: 'Main.hs' },
  { value: 'scala', label: 'Scala', version: '3.1.0', filename: 'Main.scala' },
  { value: 'elixir', label: 'Elixir', version: '1.13.3', filename: 'main.exs' },
  { value: 'dart', label: 'Dart', version: '2.16.2', filename: 'main.dart' },
  { value: 'r', label: 'R', version: '4.1.3', filename: 'main.r' },
  { value: 'clojure', label: 'Clojure', version: '1.10.3', filename: 'main.clj' },
  { value: 'fortran', label: 'Fortran', version: '11.1.0', filename: 'main.f90' },
  { value: 'lisp', label: 'Lisp', version: '2.1.2', filename: 'main.lisp' },
];

export const DEFAULT_CODELAB_LANGUAGE = 'javascript';

const GUEST_NAME_PREFIX = 'pastejet.codelab.name.v1.';
const MAX_DISPLAY_NAME = 24;

export function getCodeLabLanguage(value) {
  return CODELAB_LANGUAGES.find((language) => language.value === value) ?? null;
}

export function getCodeLabLanguageLabel(value) {
  return getCodeLabLanguage(value)?.label ?? 'Plain text';
}

/** File-style tab name shown above the editor for a language. */
export function getCodeLabFilename(value) {
  return getCodeLabLanguage(value)?.filename ?? 'main.txt';
}

/** Languages without a runtime version are edit-only. */
export function canRunCodeLabLanguage(value) {
  return Boolean(getCodeLabLanguage(value)?.version);
}

/**
 * Room documents created by earlier versions of the app use snake_case for a
 * few fields. These helpers read either shape so old rooms keep working.
 */
export function getRoomName(room) {
  return room?.room_name || room?.room || room?.name || 'Untitled room';
}

export function isRoomPrivate(room) {
  return Boolean(room?.isPrivate ?? room?.is_private);
}

export function getRoomCreatedAt(room) {
  return room?.created_date ?? room?.created_at ?? null;
}

export function getRoomOwnerUid(room) {
  return room?.owner_uid || room?.ownerUid || '';
}

export function getRoomOwnerName(room) {
  return room?.owner_name || room?.host_name || 'Host';
}

/**
 * Hosts own rooms through `owner_uid`. Anonymous guests who create a room own
 * it too, while the on-device fallback guest cannot hold live rooms. Legacy
 * rooms without `owner_uid` match full accounts by the email in `created_by`.
 */
export function isRoomOwner(room, user) {
  if (!room || !user) return false;
  if (user.isLocalGuest) return false;
  const ownerUid = getRoomOwnerUid(room);
  if (ownerUid && ownerUid === user.uid) return true;
  if (user.isAnonymous) return false;
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  const createdBy = typeof room.created_by === 'string' ? room.created_by.trim().toLowerCase() : '';
  return Boolean(email && createdBy && email === createdBy);
}

/** True when the room document lists this uid as removed by the host. */
export function isRoomBanned(room, uid) {
  if (!room || !uid) return false;
  return Array.isArray(room.banned_uids) && room.banned_uids.includes(uid);
}

/** Normalised list of removed people, newest first. */
export function getBannedUsers(room) {
  const list = Array.isArray(room?.banned_users) ? room.banned_users : [];
  return list
    .filter((entry) => entry && typeof entry.uid === 'string' && entry.uid)
    .map((entry) => ({
      uid: entry.uid,
      displayName: entry.displayName || 'Guest',
      email: entry.email || '',
      bannedAt: Number(entry.bannedAt) || 0,
    }))
    .sort((a, b) => b.bannedAt - a.bannedAt);
}

/** Short, friendly guest name derived from the session uid. */
export function getDefaultGuestName(uid) {
  const compact = String(uid || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const suffix = compact.slice(-4).padStart(4, '0');
  return `Guest ${suffix}`;
}

/** Reads a guest's locally chosen display name, if one was saved. */
export function readGuestName(uid) {
  if (!uid) return '';
  try {
    const value = localStorage.getItem(`${GUEST_NAME_PREFIX}${uid}`);
    return sanitizeDisplayName(value);
  } catch {
    return '';
  }
}

export function writeGuestName(uid, name) {
  if (!uid) return;
  try {
    localStorage.setItem(`${GUEST_NAME_PREFIX}${uid}`, sanitizeDisplayName(name));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

/** Trims control characters and caps a display name at 24 characters. */
export function sanitizeDisplayName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DISPLAY_NAME);
}

/** Validates a guest name, returning the clean value or throwing. */
export function cleanGuestName(value) {
  const clean = sanitizeDisplayName(value);
  if (clean.length < 2) throw new Error('Use at least 2 characters for your name.');
  return clean;
}
