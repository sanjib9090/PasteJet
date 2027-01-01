import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  FileCode2,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Terminal,
} from 'lucide-react';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';

const LINE_HEIGHT = 20;
const CHAR_WIDTH = 7.8;
const PADDING = 12;
const CURSOR_COLORS = ['#ff6b3d', '#3dd68c', '#f5b84d', '#38bdf8', '#f472b6', '#2dd4bf'];

function colorFor(seed) {
  const text = String(seed || '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return CURSOR_COLORS[hash % CURSOR_COLORS.length];
}

function SyncStatus({ syncState }) {
  if (syncState === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Saving
      </span>
    );
  }
  if (syncState === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-danger">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Not saved, retrying
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
      Saved
    </span>
  );
}

export default function CodeEditor({
  code,
  onChange,
  onCursorChange,
  onRun,
  isRunning,
  canRun,
  remoteCursors,
  syncState,
  execution,
  onClearOutput,
  filename = 'main.txt',
  languageLabel = 'Plain text',
  copied = false,
  onCopyCode,
  fullscreen = false,
  onToggleFullscreen,
}) {
  const textareaRef = useRef(null);
  const lineNumbersInnerRef = useRef(null);
  const cursorsInnerRef = useRef(null);
  const fullscreenButtonRef = useRef(null);
  const wasFullscreenRef = useRef(false);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [outputOpen, setOutputOpen] = useState(false);

  const lines = useMemo(() => code.split('\n'), [code]);
  const lineCount = lines.length;

  const hasOutput = Boolean(execution?.output || execution?.error);

  useEffect(() => {
    if (isRunning || hasOutput) setOutputOpen(true);
  }, [isRunning, hasOutput, execution?.output, execution?.error]);

  // Full screen mode locks page scrolling, exits on Escape and puts the caret
  // straight into the editor. Leaving it returns focus to the toggle button.
  useEffect(() => {
    if (!fullscreen) {
      if (wasFullscreenRef.current) {
        wasFullscreenRef.current = false;
        fullscreenButtonRef.current?.focus({ preventScroll: true });
      }
      return undefined;
    }

    wasFullscreenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onToggleFullscreen?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const frame = window.requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [fullscreen, onToggleFullscreen]);

  const reportCursor = (text, index) => {
    const safeIndex = Math.max(0, Math.min(index, text.length));
    const before = text.slice(0, safeIndex).split('\n');
    const position = { line: before.length, column: before[before.length - 1].length + 1 };
    setCursor(position);
    if (onCursorChange) onCursorChange(position);
  };

  const handleChange = (event) => {
    const { value, selectionStart } = event.target;
    onChange(value);
    reportCursor(value, selectionStart);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Tab' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      const el = event.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      el.setRangeText('  ', start, end, 'end');
      onChange(el.value);
      reportCursor(el.value, el.selectionEnd);
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (canRun && !isRunning) onRun();
    }
  };

  const handleScroll = (event) => {
    const { scrollTop, scrollLeft } = event.currentTarget;
    if (lineNumbersInnerRef.current) {
      lineNumbersInnerRef.current.style.transform = `translateY(${-scrollTop}px)`;
    }
    if (cursorsInnerRef.current) {
      cursorsInnerRef.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }
  };

  const handleSelect = (event) => {
    reportCursor(event.currentTarget.value, event.currentTarget.selectionStart);
  };

  const remoteList = useMemo(() => {
    return Object.entries(remoteCursors || {}).map(([id, remote]) => {
      const rawLine = Number(remote?.position?.line) || 1;
      const rawColumn = Number(remote?.position?.column) || 1;
      const line = Math.min(Math.max(1, rawLine), lineCount);
      const maxColumn = (lines[line - 1]?.length || 0) + 1;
      const column = Math.min(Math.max(1, rawColumn), maxColumn);
      return {
        id,
        line,
        column,
        displayName: remote?.displayName || id.slice(0, 6) || 'Guest',
        color: colorFor(id),
      };
    });
  }, [remoteCursors, lines, lineCount]);

  const Surface = fullscreen ? 'div' : Card;

  return (
    <Surface
      className={
        fullscreen
          ? 'fixed inset-0 z-[60] flex min-h-0 flex-col bg-surface text-text'
          : 'overflow-hidden'
      }
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2/40 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 font-mono text-[12px] text-text">
            <FileCode2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {filename}
          </span>
          <SyncStatus syncState={syncState} />
        </div>
        <div className="flex items-center gap-1.5">
          {fullscreen && (
            <span className="hidden pr-1 text-[11px] text-subtle md:inline">Esc to exit</span>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onCopyCode}
            aria-label={copied ? 'Code copied' : 'Copy code'}
            title={copied ? 'Code copied' : 'Copy code'}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
          <Button
            ref={fullscreenButtonRef}
            variant={fullscreen ? 'secondary' : 'ghost'}
            size="icon-sm"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? 'Exit full screen editor' : 'Expand editor to full screen'}
            aria-pressed={fullscreen}
            title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen editor'}
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
          <Button
            size="sm"
            onClick={onRun}
            disabled={!canRun || isRunning}
            title={canRun ? 'Run code' : 'Running is not available for this language'}
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isRunning ? 'Running' : 'Run'}
          </Button>
        </div>
      </div>

      <div
        className={cn(
          'flex overflow-hidden bg-bg',
          fullscreen
            ? 'min-h-0 flex-1'
            : 'h-[420px] sm:h-[500px] lg:h-[calc(100vh_-_21rem)] lg:min-h-[460px] lg:max-h-[760px]',
        )}
      >
        <div
          className="relative w-12 shrink-0 select-none overflow-hidden border-r border-border bg-surface-2/50"
          aria-hidden="true"
        >
          <div
            ref={lineNumbersInnerRef}
            className="py-3 pr-2.5 text-right font-mono text-[13px] leading-[20px] text-subtle"
          >
            {Array.from({ length: lineCount }, (_, index) => (
              <div key={index}>{index + 1}</div>
            ))}
          </div>
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          <textarea
            ref={textareaRef}
            value={code}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
            onSelect={handleSelect}
            onClick={handleSelect}
            onKeyUp={handleSelect}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            aria-label="Code editor"
            placeholder="Start typing your code."
            className="h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-mono text-[13px] leading-[20px] text-text caret-accent outline-none placeholder:text-subtle"
            style={{ tabSize: 2 }}
          />

          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div ref={cursorsInnerRef} className="absolute left-0 top-0">
              {remoteList.map((remote) => (
                <div
                  key={remote.id}
                  className="absolute"
                  style={{
                    left: `${PADDING + (remote.column - 1) * CHAR_WIDTH}px`,
                    top: `${PADDING + (remote.line - 1) * LINE_HEIGHT}px`,
                    height: `${LINE_HEIGHT}px`,
                  }}
                >
                  <span
                    className="block h-full w-[2px] rounded-sm"
                    style={{ backgroundColor: remote.color }}
                  />
                  <span
                    className={cn(
                      'absolute left-0 whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-medium leading-none text-black',
                      remote.line === 1 ? 'top-[20px]' : '-top-[20px]',
                    )}
                    style={{ backgroundColor: remote.color }}
                  >
                    {remote.displayName}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <button
            type="button"
            onClick={() => setOutputOpen((value) => !value)}
            aria-expanded={outputOpen}
            aria-controls="code-output-panel"
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12px] font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Terminal className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            Output
            {(hasOutput || isRunning) && (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
            )}
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 text-muted transition-transform',
                outputOpen && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </button>
          <div className="flex items-center gap-1.5">
            <span className="hidden text-[11px] text-subtle sm:inline">Ctrl + Enter to run</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[12px]"
              onClick={onClearOutput}
              disabled={!hasOutput}
            >
              Clear
            </Button>
          </div>
        </div>

        {outputOpen && (
          <div
            id="code-output-panel"
            className={cn(
              'overflow-auto border-t border-border bg-bg px-4 py-3',
              fullscreen ? 'max-h-[42vh]' : 'max-h-56',
            )}
          >
            {isRunning ? (
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Running your code.
              </div>
            ) : (
              <div className="space-y-3">
                {execution?.output && (
                  <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-text">
                    {execution.output}
                  </pre>
                )}
                {execution?.error && (
                  <pre
                    role="alert"
                    className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-danger"
                  >
                    {execution.error}
                  </pre>
                )}
                {!execution?.output && !execution?.error && (
                  <p className="text-[12.5px] text-muted">Run your code to see output here.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-surface-2/40 px-4 py-1.5 text-[11px] text-muted">
        <span>
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono sm:inline">Spaces: 2</span>
          <span className="hidden sm:inline">UTF-8</span>
          <span>{languageLabel}</span>
        </div>
      </div>
    </Surface>
  );
}
