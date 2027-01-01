/**
 * Languages offered by CodeLab. `version` is the runtime version sent to the
 * execution runner; languages without one can be edited but not executed
 * remotely.
 */
export const CODELAB_LANGUAGES = [
  { value: 'javascript', label: 'JavaScript', version: '18.15.0' },
  { value: 'python', label: 'Python', version: '3.10.0' },
  { value: 'java', label: 'Java', version: '15.0.2' },
  { value: 'cpp', label: 'C++', version: '10.2.0' },
  { value: 'html', label: 'HTML', version: null },
  { value: 'css', label: 'CSS', version: null },
  { value: 'typescript', label: 'TypeScript', version: '5.0.3' },
  { value: 'csharp', label: 'C#', version: '5.0.201' },
  { value: 'go', label: 'Go', version: '1.16.2' },
  { value: 'ruby', label: 'Ruby', version: '3.0.1' },
  { value: 'php', label: 'PHP', version: '8.0.3' },
  { value: 'swift', label: 'Swift', version: '5.3.3' },
  { value: 'kotlin', label: 'Kotlin', version: '1.8.20' },
  { value: 'rust', label: 'Rust', version: '1.68.2' },
  { value: 'sql', label: 'SQL (SQLite)', version: '3.45.1' },
  { value: 'bash', label: 'Bash', version: '5.2.0' },
  { value: 'perl', label: 'Perl', version: '5.36.0' },
  { value: 'lua', label: 'Lua', version: '5.4.4' },
  { value: 'haskell', label: 'Haskell', version: '9.0.1' },
  { value: 'scala', label: 'Scala', version: '3.1.0' },
  { value: 'elixir', label: 'Elixir', version: '1.13.3' },
  { value: 'dart', label: 'Dart', version: '2.16.2' },
  { value: 'r', label: 'R', version: '4.1.3' },
  { value: 'clojure', label: 'Clojure', version: '1.10.3' },
  { value: 'fortran', label: 'Fortran', version: '11.1.0' },
  { value: 'lisp', label: 'Lisp', version: '2.1.2' },
];

export const DEFAULT_CODELAB_LANGUAGE = 'javascript';

export function getCodeLabLanguage(value) {
  return CODELAB_LANGUAGES.find((language) => language.value === value) ?? null;
}

export function getCodeLabLanguageLabel(value) {
  return getCodeLabLanguage(value)?.label ?? 'Plain text';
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
  return room?.room_name || room?.name || 'Untitled room';
}

export function isRoomPrivate(room) {
  return Boolean(room?.isPrivate ?? room?.is_private);
}

export function getRoomCreatedAt(room) {
  return room?.created_date ?? room?.created_at ?? null;
}
