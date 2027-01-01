import React from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { getLanguageLabel, normalizeLanguage } from '../lib/languages';

const PRISM_LANGUAGE_ALIASES = {
  html: 'markup',
  xml: 'markup',
};

/** Grammars bundled with the full Prism build; anything else renders plain. */
const PRISM_LANGUAGES = new Set([
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'python',
  'java',
  'c',
  'cpp',
  'csharp',
  'go',
  'rust',
  'ruby',
  'php',
  'kotlin',
  'swift',
  'markup',
  'css',
  'json',
  'yaml',
  'sql',
  'bash',
  'markdown',
  'diff',
]);

const FONT_FAMILY = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Very large pastes skip tokenisation so the page stays responsive. */
const TOKENIZE_CHAR_LIMIT = 150_000;

export function getPrismLanguage(language) {
  const normalized = normalizeLanguage(language);
  if (normalized === 'text') return null;
  const prismLanguage = PRISM_LANGUAGE_ALIASES[normalized] || normalized;
  return PRISM_LANGUAGES.has(prismLanguage) ? prismLanguage : null;
}

const LINE_NUMBER_STYLE = {
  display: 'inline-block',
  minWidth: '2rem',
  paddingLeft: '0.875rem',
  paddingRight: '1rem',
  textAlign: 'right',
  color: 'rgb(var(--subtle))',
  opacity: 0.8,
  userSelect: 'none',
  fontSize: '12px',
};

/**
 * Read-only code/text viewer used on the paste page.
 * Sits on the app's surface tokens instead of the stock highlighter background
 * so it follows the dark/light theme.
 */
export default function CodeBlock({ content = '', language = 'text', theme = 'dark', wrap = false }) {
  const text = typeof content === 'string' ? content : String(content ?? '');
  const prismLanguage = getPrismLanguage(language);
  const shouldHighlight = Boolean(prismLanguage) && text.length <= TOKENIZE_CHAR_LIMIT;
  const isDark = theme !== 'light';

  if (!text) {
    return (
      <div className="px-5 py-8 text-center text-sm text-subtle">This paste is empty.</div>
    );
  }

  return (
    <div
      role="region"
      aria-label={`${getLanguageLabel(language)} content`}
      tabIndex={0}
      className={`max-h-[70vh] overflow-auto bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 ${
        wrap ? 'overflow-x-hidden' : ''
      }`}
    >
      {shouldHighlight ? (
        <SyntaxHighlighter
          language={prismLanguage}
          style={isDark ? oneDark : oneLight}
          showLineNumbers
          wrapLongLines={wrap}
          lineNumberStyle={LINE_NUMBER_STYLE}
          customStyle={{
            margin: 0,
            padding: '1rem 1rem 1rem 0',
            background: 'transparent',
            fontFamily: FONT_FAMILY,
            fontSize: '13px',
            lineHeight: 1.7,
          }}
          codeTagProps={{
            style: {
              fontFamily: FONT_FAMILY,
              fontSize: 'inherit',
              lineHeight: 'inherit',
              background: 'transparent',
              textShadow: 'none',
              // wrapLongLines only switches to pre-wrap; long unbroken tokens
              // (hashes, base64, URLs) also need permission to break anywhere.
              ...(wrap ? { overflowWrap: 'anywhere' } : {}),
            },
          }}
        >
          {text}
        </SyntaxHighlighter>
      ) : (
        <pre
          className={`m-0 bg-transparent px-4 py-4 font-mono text-[13px] leading-[1.7] text-text sm:px-5 ${
            wrap ? 'whitespace-pre-wrap break-words' : 'overflow-x-auto'
          }`}
          style={{ fontFamily: FONT_FAMILY }}
        >
          <code style={{ fontFamily: FONT_FAMILY }}>{text}</code>
        </pre>
      )}
    </div>
  );
}
