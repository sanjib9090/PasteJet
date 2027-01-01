import React, { useMemo, useRef } from 'react';
import { AlertCircle, Check, Loader2, Play, Terminal } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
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
}) {
  const textareaRef = useRef(null);
  const lineNumbersInnerRef = useRef(null);
  const cursorsInnerRef = useRef(null);

  const lines = useMemo(() => code.split('\n'), [code]);
  const lineCount = lines.length;

  const reportCursor = (text, index) => {
    if (!onCursorChange) return;
    const safeIndex = Math.max(0, Math.min(index, text.length));
    const before = text.slice(0, safeIndex).split('\n');
    onCursorChange({ line: before.length, column: before[before.length - 1].length + 1 });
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
    return Object.entries(remoteCursors || {}).map(([email, cursor]) => {
      const rawLine = Number(cursor?.position?.line) || 1;
      const rawColumn = Number(cursor?.position?.column) || 1;
      const line = Math.min(Math.max(1, rawLine), lineCount);
      const maxColumn = (lines[line - 1]?.length || 0) + 1;
      const column = Math.min(Math.max(1, rawColumn), maxColumn);
      return {
        email,
        line,
        column,
        displayName: cursor?.displayName || email.split('@')[0] || 'Guest',
        color: colorFor(email),
      };
    });
  }, [remoteCursors, lines, lineCount]);

  const hasOutput = Boolean(execution?.output || execution?.error);

  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-text">Editor</h2>
            <SyncStatus syncState={syncState} />
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-subtle sm:inline">Ctrl + Enter to run</span>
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

        <div className="flex h-[440px] overflow-hidden bg-bg">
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
                {remoteList.map((cursor) => (
                  <div
                    key={cursor.email}
                    className="absolute"
                    style={{
                      left: `${PADDING + (cursor.column - 1) * CHAR_WIDTH}px`,
                      top: `${PADDING + (cursor.line - 1) * LINE_HEIGHT}px`,
                      height: `${LINE_HEIGHT}px`,
                    }}
                  >
                    <span
                      className="block h-full w-[2px] rounded-sm"
                      style={{ backgroundColor: cursor.color }}
                    />
                    <span
                      className={cn(
                        'absolute left-0 whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-medium leading-none text-black',
                        cursor.line === 1 ? 'top-[20px]' : '-top-[20px]',
                      )}
                      style={{ backgroundColor: cursor.color }}
                    >
                      {cursor.displayName}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2 text-[13px] font-medium text-text">
            <Terminal className="h-4 w-4 text-muted" aria-hidden="true" />
            Output
          </div>
          <Button variant="ghost" size="sm" onClick={onClearOutput} disabled={!hasOutput}>
            Clear
          </Button>
        </div>
        <CardContent className="p-4">
          {isRunning ? (
            <div className="flex items-center gap-2 text-[13px] text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Running your code.
            </div>
          ) : (
            <div className="space-y-3">
              {execution?.output && (
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-text">
                  {execution.output}
                </pre>
              )}
              {execution?.error && (
                <pre
                  role="alert"
                  className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-danger"
                >
                  {execution.error}
                </pre>
              )}
              {!execution?.output && !execution?.error && (
                <p className="text-[13px] text-muted">Run your code to see output here.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
