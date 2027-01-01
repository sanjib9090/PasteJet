import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clipboard as ClipboardIcon,
  Clock,
  Copy,
  EyeOff,
  FileText,
  Globe,
  Info,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  Paperclip,
  RefreshCw,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { LogoMark } from '../components/Logo';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { addDoc, collection, getDocs, query, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { hashPassword } from '../lib/passwords';
import { LANGUAGES, detectLanguageFromFilename } from '../lib/languages';
import { copyToClipboard } from '../lib/clipboard';
import { cn } from '../lib/utils';

/** Firestore documents are capped at 1 MiB; keep a safety margin for metadata. */
const MAX_PASTE_BYTES = 900_000;

const EXPIRY_OPTIONS = [
  { value: '', label: 'Never' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

const EXPIRY_MS = {
  '1h': 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateSessionCode(length = 6) {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

function expiryFromKey(key) {
  const ms = EXPIRY_MS[key];
  return ms ? Timestamp.fromDate(new Date(Date.now() + ms)) : null;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
}

const INITIAL_FORM = {
  title: '',
  content: '',
  language: 'text',
  visibility: 'public',
  password: '',
  custom_url: '',
  expires_in: '',
};

const FEATURES = [
  {
    title: 'CodeLab rooms',
    description: 'Edit code together in real time with live cursors, chat and voice. Share a six-character code and start.',
    to: '/codelab',
    icon: Users,
    cta: 'Open CodeLab',
  },
  {
    title: 'Clipboard sync',
    description: 'Send text from your laptop and pick it up on your phone with a short code. Nothing to install.',
    to: '/clipboard',
    icon: ClipboardIcon,
    cta: 'Open Clipboard',
  },
  {
    title: 'Your dashboard',
    description: 'See every paste you have shared, follow view counts and remove links you no longer need.',
    to: '/dashboard',
    icon: LayoutDashboard,
    cta: 'Open Dashboard',
  },
];

export default function Home() {
  const { user, isLocalGuest, isFullAccount } = useAuth();
  const navigate = useNavigate();

  /** Firebase sessions (including the silent guest session) unlock all paste options. */
  const canUseAdvanced = Boolean(user) && !isLocalGuest;

  const [form, setForm] = useState(INITIAL_FORM);
  const [attachedFile, setAttachedFile] = useState(null);
  const [showOptions, setShowOptions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdPaste, setCreatedPaste] = useState(null);
  const [copied, setCopied] = useState(false);
  const [sessionCode, setSessionCode] = useState(() => generateSessionCode());
  const formRef = useRef(null);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');

  const effectiveVisibility = canUseAdvanced ? form.visibility : 'public';
  const activeOptionCount = useMemo(() => {
    if (!canUseAdvanced) return form.password ? 1 : 0;
    return (
      (form.visibility === 'unlisted' ? 1 : 0) +
      (form.expires_in ? 1 : 0) +
      (form.password ? 1 : 0) +
      (form.custom_url.trim() ? 1 : 0)
    );
  }, [canUseAdvanced, form]);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError('');
  };

  const handleSessionSubmit = (event) => {
    event.preventDefault();
    if (sessionCode.length !== 6) return;
    const target = `/codelab?room=${sessionCode}`;
    if (isFullAccount) {
      navigate(target);
    } else {
      // Rooms are private and need an account. Sign in first, then land
      // directly in the room with this code.
      navigate('/login', { state: { from: target } });
    }
  };

  const handleSessionCodeChange = (event) => {
    setSessionCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
  };

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;

    if (selected.size > MAX_PASTE_BYTES) {
      setError(
        `“${selected.name}” is too large (${formatBytes(selected.size)}). Attach a file under ${formatBytes(MAX_PASTE_BYTES)}.`,
      );
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => setError('Could not read that file. Please try again.');
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setForm((prev) => ({
        ...prev,
        content: text,
        language: detectLanguageFromFilename(selected.name),
        title: prev.title || selected.name,
      }));
      setAttachedFile({ name: selected.name, size: selected.size });
      setError('');
    };
    reader.readAsText(selected);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError('');
    setCopied(false);

    const content = form.content;
    if (!content.trim()) {
      setError('Add some content before creating a paste.');
      return;
    }
    if (new TextEncoder().encode(content).length > MAX_PASTE_BYTES) {
      setError(
        `This paste is larger than ${formatBytes(MAX_PASTE_BYTES)}. Each paste is stored as one Firestore document, so trim it down first.`,
      );
      return;
    }

    const customUrl = canUseAdvanced ? form.custom_url.trim() : '';
    if (customUrl && !/^[a-zA-Z0-9_-]{2,60}$/.test(customUrl)) {
      setError('Custom links can use 2 to 60 letters, numbers, hyphens or underscores.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (customUrl) {
        const existing = await getDocs(
          query(collection(db, 'pastes'), where('custom_url', '==', customUrl)),
        );
        if (!existing.empty) {
          setError('That custom link is already taken. Try another one.');
          return;
        }
      }

      const expiresAt = canUseAdvanced ? expiryFromKey(form.expires_in) : null;
      const pasteData = {
        title: form.title.trim() || 'Untitled paste',
        content,
        language: form.language,
        visibility: canUseAdvanced ? form.visibility : 'public',
        password_hash: form.password ? await hashPassword(form.password) : null,
        custom_url: customUrl || null,
        expires_at: expiresAt,
        created_date: serverTimestamp(),
        created_by: canUseAdvanced ? user.uid : 'anonymous',
        views: 0,
      };

      const docRef = await addDoc(collection(db, 'pastes'), pasteData);

      setCreatedPaste({
        id: docRef.id,
        custom_url: pasteData.custom_url,
        visibility: pasteData.visibility,
        hasPassword: Boolean(pasteData.password_hash),
        hasExpiry: Boolean(expiresAt),
      });
      setForm(INITIAL_FORM);
      setAttachedFile(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Error creating paste:', err);
      setError('Could not create the paste. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  const pasteUrl = createdPaste
    ? `${window.location.origin}/view/${createdPaste.custom_url || createdPaste.id}`
    : '';

  const copyLink = async () => {
    if (!pasteUrl) return;
    try {
      await copyToClipboard(pasteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy automatically. Select the link and copy it.');
    }
  };

  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border">
        <div aria-hidden="true" className="bg-grid mask-fade-b pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-12 pt-14 sm:px-6 sm:pb-16 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-balance text-[38px] font-semibold leading-[1.04] tracking-tight text-text sm:text-6xl">
              Collaborate, <span className="font-display text-[1.08em] font-normal italic">Create</span> and Share
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-[15px] leading-relaxed text-muted sm:text-[17px]">
              Real-time code editing, file sharing and clipboard sync in one simple workspace.
            </p>

            <div className="mx-auto mt-8 w-full max-w-md text-left sm:mt-9">
              <label
                htmlFor="session-code"
                className="mb-2 block text-center font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-subtle"
              >
                Start a new session
              </label>
              <form onSubmit={handleSessionSubmit} className="flex items-stretch gap-2">
                <div className="relative min-w-0 flex-1">
                  <Users
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="session-code"
                    value={sessionCode}
                    onChange={handleSessionCodeChange}
                    maxLength={6}
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="characters"
                    aria-label="Session code"
                    className="h-11 w-full rounded-lg border border-border bg-surface pl-9 pr-10 font-mono text-[15px] font-medium uppercase tracking-[0.22em] text-text shadow-sm transition-colors placeholder:text-subtle focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                  <button
                    type="button"
                    onClick={() => setSessionCode(generateSessionCode())}
                    title="Generate a new code"
                    aria-label="Generate a new session code"
                    className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <Button type="submit" size="lg" className="h-11 px-6" disabled={sessionCode.length !== 6}>
                  Go
                </Button>
              </form>
              <p className="mt-2.5 text-center text-[12.5px] leading-relaxed text-subtle">
                {isFullAccount
                  ? 'Opens a live CodeLab room with this code. Share it with anyone to edit together.'
                  : 'CodeLab rooms are private. You will sign in once, then the room opens with this code.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Paste composer */}
      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-12">
        {createdPaste && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 animate-fade-up rounded-xl border border-success/30 bg-success/10 p-4 sm:p-5"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold text-text">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  Paste created
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">
                  {createdPaste.visibility === 'unlisted'
                    ? 'Only people with this link can open it.'
                    : 'Anyone with this link can open it.'}
                  {createdPaste.hasPassword ? ' The password is required to read it.' : ''}
                  {createdPaste.hasExpiry ? ' It expires automatically.' : ''}
                </p>
                <div className="mt-2.5 flex items-center gap-1.5">
                  <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-text">
                    {pasteUrl}
                  </code>
                  <Button variant="secondary" size="sm" onClick={copyLink} aria-label="Copy paste link">
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
              <Button
                size="sm"
                className="shrink-0 self-start sm:self-center"
                onClick={() => navigate(`/view/${createdPaste.custom_url || createdPaste.id}`)}
              >
                Open paste
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {isLocalGuest && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-3 text-[13px] leading-relaxed text-text">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>
              This is a limited session on this device. Pastes you create here are public and will not appear in a
              dashboard.{' '}
              <Link to="/login" className="font-medium text-accent underline underline-offset-4">
                Sign in
              </Link>{' '}
              to keep a history.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
        )}

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <Card className="overflow-hidden shadow-xl shadow-black/[0.05]">
            {/* Title + language */}
            <div className="flex flex-col gap-3 border-b border-border bg-surface-2/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <FileText className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
                <input
                  id="title"
                  value={form.title}
                  onChange={(event) => updateField('title', event.target.value)}
                  placeholder="Untitled paste"
                  aria-label="Paste title"
                  maxLength={120}
                  className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-text placeholder:text-subtle focus:outline-none"
                />
              </div>
              <Select
                aria-label="Language"
                value={form.language}
                onChange={(event) => updateField('language', event.target.value)}
                containerClassName="w-full sm:w-[150px]"
                className="h-8 bg-surface text-[12.5px] font-medium"
              >
                {LANGUAGES.map((language) => (
                  <option key={language.value} value={language.value}>
                    {language.label}
                  </option>
                ))}
              </Select>
            </div>

            {/* Content */}
            <label htmlFor="content" className="sr-only">
              Paste content
            </label>
            <textarea
              id="content"
              value={form.content}
              onChange={(event) => updateField('content', event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Paste code, text or logs here…"
              spellCheck={false}
              rows={12}
              className="block min-h-[240px] w-full resize-y bg-transparent px-4 py-4 font-mono text-[13.5px] leading-relaxed text-text placeholder:text-subtle focus:outline-none sm:min-h-[300px] sm:px-5"
            />

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-1">
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text focus-within:ring-2 focus-within:ring-accent/60">
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                  Attach file
                  <input
                    type="file"
                    className="sr-only"
                    onChange={handleFileChange}
                    accept=".txt,.log,.md,.markdown,.js,.mjs,.cjs,.jsx,.ts,.tsx,.py,.java,.c,.h,.cpp,.cc,.cs,.go,.rs,.rb,.php,.kt,.swift,.html,.htm,.css,.json,.xml,.yml,.yaml,.sql,.sh,.diff,.patch"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowOptions((open) => !open)}
                  aria-expanded={showOptions}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                    showOptions ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface-2 hover:text-text',
                  )}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Options
                  {activeOptionCount > 0 && (
                    <span className="rounded bg-accent/15 px-1.5 text-[11px] font-semibold leading-5 text-accent">
                      {activeOptionCount}
                    </span>
                  )}
                </button>

                {attachedFile && (
                  <span className="inline-flex h-8 max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-surface-2 pl-2.5 pr-1 text-[12.5px] text-muted">
                    <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{attachedFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      aria-label={`Remove ${attachedFile.name}`}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-subtle hover:bg-surface-3 hover:text-text"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="hidden font-mono text-[11px] text-subtle sm:inline">
                  {isMac ? '⌘' : 'Ctrl'}+Enter
                </span>
                <Button type="submit" disabled={isSubmitting || !form.content.trim()}>
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isSubmitting ? 'Creating…' : 'Create paste'}
                </Button>
              </div>
            </div>

            {/* Options */}
            {showOptions && (
              <div className="grid gap-4 border-t border-border bg-surface-2/30 px-4 py-4 sm:grid-cols-2 sm:px-5 sm:py-5">
                <div className="space-y-1.5">
                  <Label id="visibility-label">Visibility</Label>
                  <div
                    role="group"
                    aria-labelledby="visibility-label"
                    className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-2/60 p-1"
                  >
                    <button
                      type="button"
                      aria-pressed={effectiveVisibility === 'public'}
                      onClick={() => updateField('visibility', 'public')}
                      className={cn(
                        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                        effectiveVisibility === 'public'
                          ? 'bg-surface text-text shadow-sm'
                          : 'text-muted hover:text-text',
                      )}
                    >
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      Public
                    </button>
                    <button
                      type="button"
                      disabled={!canUseAdvanced}
                      aria-pressed={effectiveVisibility === 'unlisted'}
                      onClick={() => updateField('visibility', 'unlisted')}
                      title={canUseAdvanced ? 'Only people with the link can find it' : 'Sign in to use unlisted links'}
                      className={cn(
                        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-50',
                        effectiveVisibility === 'unlisted'
                          ? 'bg-surface text-text shadow-sm'
                          : 'text-muted hover:text-text',
                      )}
                    >
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Unlisted
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="expires_in" className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Expires
                  </Label>
                  <Select
                    id="expires_in"
                    value={canUseAdvanced ? form.expires_in : ''}
                    onChange={(event) => updateField('expires_in', event.target.value)}
                    disabled={!canUseAdvanced}
                    title={canUseAdvanced ? undefined : 'Sign in to set an expiry'}
                  >
                    {EXPIRY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password" className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Password <span className="font-normal text-subtle">optional</span>
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(event) => updateField('password', event.target.value)}
                    placeholder="Leave empty for no password"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="custom_url" className="flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Custom link <span className="font-normal text-subtle">optional</span>
                  </Label>
                  <div className="flex items-center overflow-hidden rounded-lg border border-border bg-surface-2/60 transition-colors focus-within:border-accent/70 focus-within:ring-2 focus-within:ring-accent/20">
                    <span className="pl-3 font-mono text-[12px] text-subtle">/view/</span>
                    <input
                      id="custom_url"
                      value={canUseAdvanced ? form.custom_url : ''}
                      onChange={(event) => updateField('custom_url', event.target.value)}
                      placeholder="my-snippet"
                      disabled={!canUseAdvanced}
                      title={canUseAdvanced ? undefined : 'Sign in to set a custom link'}
                      maxLength={60}
                      className="h-10 min-w-0 flex-1 bg-transparent px-1.5 pr-3 font-mono text-[13px] text-text placeholder:text-subtle focus:outline-none disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {!canUseAdvanced && (
                  <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted sm:col-span-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
                    <span>
                      {isLocalGuest
                        ? 'Limited sessions can only create public pastes. '
                        : 'Unlisted links, expiry and custom links need a live session. '}
                      <Link
                        to="/login"
                        state={{ from: '/' }}
                        className="font-medium text-accent underline underline-offset-4"
                      >
                        Sign in
                      </Link>{' '}
                      or reload the page to unlock them.
                    </span>
                  </p>
                )}
              </div>
            )}
          </Card>
        </form>

        {!showOptions && (
          <p className="mt-3 text-center text-[12.5px] text-subtle">
            {canUseAdvanced
              ? 'Add a password, expiry or custom link from Options.'
              : 'Pasting without a live session creates a public paste. Sign in to unlock more options.'}
          </p>
        )}
      </section>

      {/* Feature strip */}
      <section className="border-t border-border bg-surface/40">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-14">
          <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
            {FEATURES.map((feature) => (
              <Link
                key={feature.to}
                to={feature.to}
                className="group flex flex-col bg-surface p-5 transition-colors hover:bg-surface-2/60 sm:p-6"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent">
                  <feature.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-[15px] font-semibold tracking-tight text-text">{feature.title}</h2>
                <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-muted">{feature.description}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-text">
                  {feature.cta}
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-[12.5px] text-subtle sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <LogoMark className="h-5 w-5" />
            <span>Paste, share and collaborate.</span>
          </div>
          <nav aria-label="Footer" className="flex items-center gap-5">
            <Link to="/codelab" className="transition-colors hover:text-text">
              CodeLab
            </Link>
            <Link to="/clipboard" className="transition-colors hover:text-text">
              Clipboard
            </Link>
            <Link to="/dashboard" className="transition-colors hover:text-text">
              Dashboard
            </Link>
            {!isFullAccount && (
              <Link to="/login" className="transition-colors hover:text-text">
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}
