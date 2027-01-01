import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileQuestion,
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  TimerOff,
  WrapText,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Badge } from '../components/ui/badge';
import CodeBlock from '../components/CodeBlock';
import { db } from '../firebase';
import { collection, doc, getDoc, getDocs, increment, query, updateDoc, where } from 'firebase/firestore';
import { isPasswordProtected, verifyPassword } from '../lib/passwords';
import { getLanguageExtension, getLanguageLabel } from '../lib/languages';
import { cn } from '../lib/utils';

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const TOOLBAR_BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/** Accepts Firestore Timestamps, Dates, millisecond numbers and ISO strings. */
function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    try {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return null;
}

/** Only metadata that is safe to keep in React state; content and hashes stay in a ref. */
function toMeta(data) {
  return {
    id: data.id,
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Untitled paste',
    language: data.language || 'text',
    visibility: data.visibility === 'unlisted' ? 'unlisted' : 'public',
    // Older clients wrote `created_date`; keep reading it as a fallback.
    created_at: toDate(data.created_date ?? data.created_at),
    expires_at: toDate(data.expires_at),
    views: Number.isFinite(Number(data.views)) ? Number(data.views) : 0,
  };
}

function formatDate(date) {
  if (!date) return '';
  try {
    return DATE_FORMATTER.format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

function buildFilename(title, language) {
  const extension = getLanguageExtension(language);
  const base = String(title || '')
    // Strip characters that are invalid in filenames on Windows and POSIX.
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|[. ]+$/g, '')
    .slice(0, 64)
    .trim();
  const name = base || 'paste';
  return name.toLowerCase().endsWith(`.${extension}`) ? name : `${name}.${extension}`;
}

function legacyCopy(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.select();
    if (!document.execCommand('copy')) throw new Error('Copy failed');
  } finally {
    textarea.remove();
  }
}

async function writeToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Permission denied or the document lost focus: try the legacy path.
    }
  }
  legacyCopy(text);
}

function StatusPanel({ icon: Icon, title, description, children }) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-24">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface text-muted shadow-sm">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-balance text-2xl font-semibold tracking-tight text-text sm:text-[28px]">
        {title}
      </h1>
      <p className="mt-2.5 max-w-md text-balance text-[14.5px] leading-relaxed text-muted">{description}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{children}</div>
    </div>
  );
}

export default function PasteView({ theme = 'dark' }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [status, setStatus] = useState('loading');
  const [meta, setMeta] = useState(null);
  const [content, setContent] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [viewBump, setViewBump] = useState(0);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const [wrap, setWrap] = useState(false);
  const [linkCopy, setLinkCopy] = useState('idle');
  const [codeCopy, setCodeCopy] = useState('idle');

  /** Full Firestore document, including content and password hash. Never render directly. */
  const rawRef = useRef(null);
  const countedRef = useRef(new Set());
  const linkTimerRef = useRef(null);
  const codeTimerRef = useRef(null);

  useEffect(() => {
    let active = true;

    setStatus('loading');
    setMeta(null);
    setContent('');
    setViewBump(0);
    setPassword('');
    setShowPassword(false);
    setPasswordBusy(false);
    setPasswordError('');
    setWrap(false);
    setLinkCopy('idle');
    setCodeCopy('idle');
    rawRef.current = null;

    (async () => {
      try {
        let snapshot = await getDoc(doc(db, 'pastes', id));
        if (!snapshot.exists()) {
          const matches = await getDocs(
            query(collection(db, 'pastes'), where('custom_url', '==', id)),
          );
          snapshot = matches.empty ? null : matches.docs[0];
        }
        if (!active) return;

        if (!snapshot || !snapshot.exists()) {
          setStatus('missing');
          return;
        }

        const data = { ...snapshot.data(), id: snapshot.id };
        rawRef.current = data;
        const info = toMeta(data);
        setMeta(info);

        if (info.expires_at && info.expires_at.getTime() <= Date.now()) {
          setStatus('expired');
          return;
        }

        if (isPasswordProtected(data)) {
          setStatus('locked');
          return;
        }

        setContent(typeof data.content === 'string' ? data.content : '');
        setStatus('ready');
      } catch (error) {
        console.error('Failed to load paste:', error?.code || error?.message || error);
        if (active) setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [id, attempt]);

  // Count a view once per paste, only after the content is actually shown.
  useEffect(() => {
    if (status !== 'ready' || !meta?.id) return;
    if (countedRef.current.has(meta.id)) return;
    countedRef.current.add(meta.id);

    updateDoc(doc(db, 'pastes', meta.id), { views: increment(1) })
      .then(() => setViewBump(1))
      .catch(() => {
        // Best effort: stricter rules may reserve document updates for the owner.
      });
  }, [status, meta?.id]);

  useEffect(() => {
    if (!meta?.title) return undefined;
    const previous = document.title;
    document.title = `${meta.title} — PasteJet`;
    return () => {
      document.title = previous;
    };
  }, [meta?.title]);

  useEffect(
    () => () => {
      window.clearTimeout(linkTimerRef.current);
      window.clearTimeout(codeTimerRef.current);
    },
    [],
  );

  const lineCount = useMemo(
    () => (content ? content.split(/\r\n|\r|\n/).length : 0),
    [content],
  );

  const handleUnlock = async (event) => {
    event.preventDefault();
    if (passwordBusy) return;
    if (!password) {
      setPasswordError('Enter the password to continue.');
      return;
    }

    const data = rawRef.current;
    if (!data) {
      setPasswordError('This paste is no longer available. Reload the page.');
      return;
    }

    setPasswordBusy(true);
    setPasswordError('');
    try {
      const unlocked = await verifyPassword(password, data);
      if (!unlocked) {
        setPasswordError('Incorrect password. Try again.');
        setPasswordBusy(false);
        return;
      }
      setContent(typeof data.content === 'string' ? data.content : '');
      setPassword('');
      setStatus('ready');
    } catch (error) {
      console.error('Password check failed:', error?.message || error);
      setPasswordError('Could not check the password right now. Try again.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const copyLink = async () => {
    window.clearTimeout(linkTimerRef.current);
    try {
      await writeToClipboard(window.location.href);
      setLinkCopy('copied');
    } catch {
      setLinkCopy('failed');
    }
    linkTimerRef.current = window.setTimeout(() => setLinkCopy('idle'), 2000);
  };

  const copyCode = async () => {
    window.clearTimeout(codeTimerRef.current);
    try {
      await writeToClipboard(content);
      setCodeCopy('copied');
    } catch {
      setCodeCopy('failed');
    }
    codeTimerRef.current = window.setTimeout(() => setCodeCopy('idle'), 2000);
  };

  const downloadCode = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = buildFilename(meta?.title, meta?.language);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (status === 'loading') {
    return (
      <div
        className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8"
        aria-busy="true"
        aria-live="polite"
      >
        <span className="sr-only">Loading paste…</span>
        <div className="flex items-center justify-between gap-3">
          <div className="h-8 w-24 animate-pulse rounded-lg bg-surface-2" />
          <div className="h-8 w-28 animate-pulse rounded-lg bg-surface-2" />
        </div>
        <div className="mt-6 h-5 w-20 animate-pulse rounded-md bg-surface-2" />
        <div className="mt-4 h-8 w-3/5 max-w-md animate-pulse rounded-lg bg-surface-2" />
        <div className="mt-4 h-4 w-56 max-w-full animate-pulse rounded bg-surface-2" />
        <div className="mt-6 h-72 animate-pulse rounded-xl border border-border bg-surface" />
      </div>
    );
  }

  if (status === 'missing') {
    return (
      <StatusPanel
        icon={FileQuestion}
        title="Paste not found"
        description="This link is broken or the paste was removed. Check the address and try again."
      >
        <Button onClick={() => navigate('/')}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create a new paste
        </Button>
      </StatusPanel>
    );
  }

  if (status === 'expired') {
    return (
      <StatusPanel
        icon={TimerOff}
        title="This paste has expired"
        description="The owner set it to expire automatically, so its content is no longer available."
      >
        <Button onClick={() => navigate('/')}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create a new paste
        </Button>
      </StatusPanel>
    );
  }

  if (status === 'error') {
    return (
      <StatusPanel
        icon={AlertCircle}
        title="Could not load this paste"
        description="Something went wrong while fetching it. Check your connection and try again."
      >
        <Button onClick={() => setAttempt((value) => value + 1)}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
        <Button variant="secondary" onClick={() => navigate('/')}>
          New paste
        </Button>
      </StatusPanel>
    );
  }

  if (status === 'locked') {
    const title = meta?.title;
    return (
      <div className="mx-auto w-full max-w-md px-4 py-12 sm:px-6 sm:py-16">
        <Card className="p-6 shadow-xl shadow-black/[0.05] sm:p-7">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-accent">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-text">Password required</h1>
          <p className="mt-1.5 break-words text-sm leading-relaxed text-muted">
            {title ? (
              <>
                “{title}” is password protected. Enter the password to view it.
              </>
            ) : (
              'This paste is password protected. Enter the password to view it.'
            )}
          </p>

          <form onSubmit={handleUnlock} className="mt-5 space-y-3" noValidate>
            <div>
              <Label htmlFor="paste-password">Password</Label>
              <div className="relative mt-1.5">
                <Input
                  id="paste-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (passwordError) setPasswordError('');
                  }}
                  autoFocus
                  autoComplete="off"
                  placeholder="Enter password"
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? 'paste-password-error' : undefined}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {passwordError && (
                <p
                  id="paste-password-error"
                  role="alert"
                  className="mt-2 flex items-start gap-1.5 text-[13px] leading-relaxed text-danger"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{passwordError}</span>
                </p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={passwordBusy}>
              {passwordBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
              {passwordBusy ? 'Checking…' : 'Unlock paste'}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-[13px] text-muted">
          <Link
            to="/"
            className="font-medium text-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            Create your own paste
          </Link>
        </p>
      </div>
    );
  }

  const isUnlisted = meta.visibility === 'unlisted';
  const createdLabel = formatDate(meta.created_at);
  const expiresLabel = formatDate(meta.expires_at);
  const displayViews = meta.views + viewBump;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="-ml-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          New paste
        </Link>
        <Button variant="secondary" size="sm" onClick={copyLink} aria-live="polite">
          {linkCopy === 'copied' ? (
            <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          ) : linkCopy === 'failed' ? (
            <AlertCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
          ) : (
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {linkCopy === 'copied' ? 'Link copied' : linkCopy === 'failed' ? 'Copy failed' : 'Copy link'}
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Badge variant="secondary">
          {isUnlisted ? (
            <EyeOff className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Globe className="h-3 w-3" aria-hidden="true" />
          )}
          {isUnlisted ? 'Unlisted' : 'Public'}
        </Badge>
        <Badge variant="warning">
          <Lock className="h-3 w-3" aria-hidden="true" />
          Protected
        </Badge>
      </div>

      <h1 className="mt-3 break-words text-balance text-2xl font-semibold tracking-tight text-text sm:text-[30px] sm:leading-tight">
        {meta.title}
      </h1>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted">
        {createdLabel && (
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
            <span>{createdLabel}</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <Eye className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
          <span>
            {displayViews} {displayViews === 1 ? 'view' : 'views'}
          </span>
        </span>
        {expiresLabel && (
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
            <span>Expires {expiresLabel}</span>
          </span>
        )}
      </div>

      <Card className="mt-5 overflow-hidden shadow-xl shadow-black/[0.05]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2/40 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2 pl-1 font-mono text-[11px] uppercase tracking-[0.14em] text-subtle">
            <span className="truncate text-muted">{getLanguageLabel(meta.language)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {lineCount} {lineCount === 1 ? 'line' : 'lines'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setWrap((value) => !value)}
              aria-pressed={wrap}
              title={wrap ? 'Disable line wrapping' : 'Wrap long lines'}
              className={cn(
                TOOLBAR_BUTTON,
                wrap
                  ? 'bg-surface text-text shadow-sm ring-1 ring-border'
                  : 'text-muted hover:bg-surface hover:text-text',
              )}
            >
              <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
              Wrap
            </button>
            <button
              type="button"
              onClick={copyCode}
              aria-live="polite"
              className={cn(TOOLBAR_BUTTON, 'text-muted hover:bg-surface hover:text-text')}
            >
              {codeCopy === 'copied' ? (
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              ) : codeCopy === 'failed' ? (
                <AlertCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {codeCopy === 'copied' ? 'Copied' : codeCopy === 'failed' ? 'Copy failed' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={downloadCode}
              className={cn(TOOLBAR_BUTTON, 'text-muted hover:bg-surface hover:text-text')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download
            </button>
          </div>
        </div>

        <CodeBlock content={content} language={meta.language} theme={theme} wrap={wrap} />
      </Card>

      <div className="mt-8 flex flex-col items-center justify-between gap-3 rounded-xl border border-border bg-surface/60 px-4 py-4 text-center sm:flex-row sm:px-5 sm:text-left">
        <p className="text-[13.5px] text-muted">
          PasteJet keeps snippets, logs and notes one link away.
        </p>
        <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Create your own paste
        </Button>
      </div>
    </div>
  );
}
