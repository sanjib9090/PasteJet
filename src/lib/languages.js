/** Languages offered in the paste composer. Values are stored on the paste document. */
export const LANGUAGES = [
  { value: 'text', label: 'Plain text', extension: 'txt' },
  { value: 'javascript', label: 'JavaScript', extension: 'js' },
  { value: 'typescript', label: 'TypeScript', extension: 'ts' },
  { value: 'jsx', label: 'JSX', extension: 'jsx' },
  { value: 'tsx', label: 'TSX', extension: 'tsx' },
  { value: 'python', label: 'Python', extension: 'py' },
  { value: 'java', label: 'Java', extension: 'java' },
  { value: 'c', label: 'C', extension: 'c' },
  { value: 'cpp', label: 'C++', extension: 'cpp' },
  { value: 'csharp', label: 'C#', extension: 'cs' },
  { value: 'go', label: 'Go', extension: 'go' },
  { value: 'rust', label: 'Rust', extension: 'rs' },
  { value: 'ruby', label: 'Ruby', extension: 'rb' },
  { value: 'php', label: 'PHP', extension: 'php' },
  { value: 'kotlin', label: 'Kotlin', extension: 'kt' },
  { value: 'swift', label: 'Swift', extension: 'swift' },
  { value: 'html', label: 'HTML', extension: 'html' },
  { value: 'css', label: 'CSS', extension: 'css' },
  { value: 'json', label: 'JSON', extension: 'json' },
  { value: 'xml', label: 'XML', extension: 'xml' },
  { value: 'yaml', label: 'YAML', extension: 'yml' },
  { value: 'sql', label: 'SQL', extension: 'sql' },
  { value: 'bash', label: 'Bash', extension: 'sh' },
  { value: 'markdown', label: 'Markdown', extension: 'md' },
  { value: 'diff', label: 'Diff', extension: 'diff' },
];

const BY_VALUE = new Map(LANGUAGES.map((lang) => [lang.value, lang]));

/** Older pastes may hold values outside the current list (e.g. "shell"); be forgiving. */
export function normalizeLanguage(value) {
  const key = String(value || 'text').toLowerCase();
  if (BY_VALUE.has(key)) return key;
  if (key === 'plaintext' || key === 'txt' || key === 'plain') return 'text';
  if (key === 'sh' || key === 'shell' || key === 'zsh') return 'bash';
  if (key === 'c++' || key === 'cplusplus') return 'cpp';
  if (key === 'c#' || key === 'cs') return 'csharp';
  if (key === 'htm') return 'html';
  if (key === 'md') return 'markdown';
  if (key === 'yml') return 'yaml';
  if (key === 'rb') return 'ruby';
  if (key === 'rs') return 'rust';
  if (key === 'py') return 'python';
  if (key === 'ts') return 'typescript';
  return key || 'text';
}

export function getLanguageLabel(value) {
  const key = normalizeLanguage(value);
  return BY_VALUE.get(key)?.label ?? key;
}

export function getLanguageExtension(value) {
  const key = normalizeLanguage(value);
  return BY_VALUE.get(key)?.extension ?? 'txt';
}

const EXTENSION_TO_LANGUAGE = {
  txt: 'text',
  log: 'text',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  py: 'python',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  kt: 'kotlin',
  swift: 'swift',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  json: 'json',
  xml: 'xml',
  svg: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  md: 'markdown',
  markdown: 'markdown',
  diff: 'diff',
  patch: 'diff',
};

/** Best-effort language guess from a filename. */
export function detectLanguageFromFilename(filename) {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  return EXTENSION_TO_LANGUAGE[ext] || 'text';
}
