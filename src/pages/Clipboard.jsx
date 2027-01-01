import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Clipboard as ClipboardIcon,
  Copy,
  Eye,
  Loader2,
  Monitor,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import { addDoc, collection, getDocs, query, Timestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { copyToClipboard } from '../lib/clipboard';
import { formatDateTime, toDate } from '../lib/dates';
import { isLocalGuest } from '../lib/user';
import { cn } from '../lib/utils';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[A-Z0-9]{6}$/;
const MAX_CLIPBOARD_BYTES = 900_000;
const LOCAL_HISTORY_KEY = 'pastejet.clipboard.local.v1';
const LOCAL_HISTORY_LIMIT = 30;

class ClipboardErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto w-full max-w-lg px-4 py-16 text-center sm:px-6">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-warning">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-text">Clipboard is unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Something went wrong while showing this page. Reload to try again.
          </p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Reload page
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

function detectDeviceName() {
  if (typeof navigator === 'undefined') return 'This device';
  const agent = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(agent)) return 'iPhone';
  if (/Android/.test(agent)) return 'Android';
  if (/Mac/.test(agent)) return 'Mac';
  if (/Windows/.test(agent)) return 'Windows PC';
  if (/Linux/.test(agent)) return 'Linux';
  return 'This device';
}

function isMobileDevice(name) {
  return /iPhone|iPad|iPod|Android/i.test(name || '');
}

function generateCode() {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

function readLocalHistory() {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(items) {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(items.slice(0, LOCAL_HISTORY_LIMIT)));
  } catch {
    /* storage can be unavailable in private mode */
  }
}

function mapClipboard(docSnapshot) {
  const data = docSnapshot.data() || {};
  return {
    id: docSnapshot.id,
    code: typeof data.clipboard_id === 'string' ? data.clipboard_id : '',
    content: typeof data.content === 'string' ? data.content : '',
    deviceName: typeof data.device_name === 'string' && data.device_name.trim() ? data.device_name.trim() : 'Unknown device',
    createdAt: toDate(data.created_date),
    local: false,
  };
}

function upsertByCode(items, entry) {
  return [entry, ...items.filter((item) => item.code !== entry.code)].slice(0, LOCAL_HISTORY_LIMIT);
}

function FieldError({ id, children }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-danger">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function CardHeading({ icon: Icon, title, description }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-tight tracking-tight text-text">{title}</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{description}</p>
      </div>
    </div>
  );
}

function CodeInput({ id, label, value, onChange, disabled, invalid, describedBy }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
        placeholder="ABC123"
        maxLength={6}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || undefined}
        className="mt-1.5 h-11 text-center font-mono text-[17px] font-medium uppercase tracking-[0.32em] placeholder:tracking-[0.32em] placeholder:text-subtle"
      />
    </div>
  );
}

function RecentRow({ item, copied, onCopy, onPreview }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted">
          {isMobileDevice(item.deviceName) ? (
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Monitor className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-[13.5px] font-medium text-text">{item.deviceName}</p>
            <span className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11.5px] font-medium tracking-[0.14em] text-text">
              {item.code}
            </span>
            {item.createdAt && (
              <span className="text-[12px] text-subtle">{formatDateTime(item.createdAt)}</span>
            )}
          </div>
          <pre className="mt-1.5 max-h-12 overflow-hidden whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-muted">
            {item.content.length > 240 ? `${item.content.slice(0, 240)}…` : item.content}
          </pre>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onCopy(item)}
          aria-live="polite"
          className={cn('px-2.5', copied && 'text-success hover:text-success')}
        >
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onPreview(item)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Preview
        </Button>
      </div>
    </li>
  );
}

function ClipboardPage() {
  const { user } = useAuth();
  const canUseCloud = Boolean(user) && !isLocalGuest(user);
  const userId = user?.uid || '';

  const [deviceName, setDeviceName] = useState(() => detectDeviceName());
  const [newContent, setNewContent] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [shared, setShared] = useState(null);
  const [codeCopied, setCodeCopied] = useState(false);

  const [retrieveId, setRetrieveId] = useState('');
  const [retrieveBusy, setRetrieveBusy] = useState(false);
  const [retrieveError, setRetrieveError] = useState('');
  const [retrieveResult, setRetrieveResult] = useState(null);

  const [viewId, setViewId] = useState('');
  const [viewBusy, setViewBusy] = useState(false);
  const [viewError, setViewError] = useState('');
  const [viewed, setViewed] = useState(null);
  const [viewCopied, setViewCopied] = useState(false);

  const [recent, setRecent] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState('');
  const [recentAttempt, setRecentAttempt] = useState(0);
  const [copiedId, setCopiedId] = useState(null);
  const [localRevision, setLocalRevision] = useState(0);

  const copyTimerRef = useRef(null);
  const codeTimerRef = useRef(null);

  useEffect(
    () => () => {
      window.clearTimeout(copyTimerRef.current);
      window.clearTimeout(codeTimerRef.current);
    },
    [],
  );

  const saveLocalEntry = useCallback((entry) => {
    const next = upsertByCode(readLocalHistory(), entry);
    writeLocalHistory(next);
    setLocalRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;
    setRecentError('');

    if (!canUseCloud || !userId) {
      const local = readLocalHistory();
      setRecent(local);
      setRecentLoading(false);
      return () => {
        active = false;
      };
    }

    setRecentLoading(true);
    getDocs(query(collection(db, 'clipboards'), where('created_by', '==', userId)))
      .then((snapshot) => {
        if (!active) return;
        const rows = snapshot.docs
          .map(mapClipboard)
          .filter((item) => item.code)
          .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
          .slice(0, 50);
        setRecent(rows);
        setRecentLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        console.warn('Could not load clipboard history:', error?.code || error?.message || error);
        setRecentError('Could not load your recent clipboards. Check your connection and try again.');
        setRecentLoading(false);
      });

    return () => {
      active = false;
    };
  }, [canUseCloud, userId, recentAttempt, localRevision]);

  const flashCopied = (id) => {
    window.clearTimeout(copyTimerRef.current);
    setCopiedId(id);
    copyTimerRef.current = window.setTimeout(
      () => setCopiedId((current) => (current === id ? null : current)),
      2000,
    );
  };

  const handleShare = async (event) => {
    event.preventDefault();
    if (sending) return;
    setSendError('');
    setShared(null);
    setCodeCopied(false);

    const content = newContent;
    if (!content.trim()) {
      setSendError('Add some text before creating a code.');
      return;
    }
    if (new TextEncoder().encode(content).length > MAX_CLIPBOARD_BYTES) {
      setSendError('This clipboard is too large. Trim it down and try again.');
      return;
    }

    setSending(true);
    try {
      let code = '';
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const candidate = generateCode();
        const existing = await getDocs(
          query(collection(db, 'clipboards'), where('clipboard_id', '==', candidate)),
        );
        if (existing.empty) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        setSendError('Could not find a free code right now. Try again in a moment.');
        return;
      }

      const createdAt = new Date();
      const payload = {
        content,
        device_name: deviceName.trim() || 'This device',
        clipboard_id: code,
        created_date: Timestamp.fromDate(createdAt),
        created_by: canUseCloud && userId ? userId : 'anonymous',
      };
      const docRef = await addDoc(collection(db, 'clipboards'), payload);

      const entry = {
        id: docRef.id,
        code,
        content,
        deviceName: payload.device_name,
        createdAt,
        local: !canUseCloud,
      };

      if (canUseCloud) {
        setRecent((current) => [entry, ...current.filter((item) => item.code !== code)].slice(0, 50));
      } else {
        saveLocalEntry({ ...entry, createdAt: createdAt.toISOString() });
      }

      setShared({ code });
      setNewContent('');
    } catch (error) {
      console.warn('Could not create clipboard:', error?.code || error?.message || error);
      setSendError('Could not share this clipboard. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleCopyCode = async () => {
    if (!shared?.code) return;
    window.clearTimeout(codeTimerRef.current);
    try {
      await copyToClipboard(shared.code);
      setCodeCopied(true);
      codeTimerRef.current = window.setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      setCodeCopied(false);
    }
  };

  const handleRetrieve = async (event) => {
    event.preventDefault();
    if (retrieveBusy) return;
    setRetrieveError('');
    setRetrieveResult(null);

    const code = retrieveId.trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) {
      setRetrieveError('Enter the 6-character code.');
      return;
    }

    setRetrieveBusy(true);
    try {
      const snapshot = await getDocs(
        query(collection(db, 'clipboards'), where('clipboard_id', '==', code)),
      );
      if (snapshot.empty) {
        setRetrieveError('No clipboard was found with that code. Check the code and try again.');
        return;
      }

      const item = mapClipboard(snapshot.docs[0]);
      try {
        await copyToClipboard(item.content);
        setRetrieveResult({
          status: 'copied',
          code: item.code,
          deviceName: item.deviceName,
          length: item.content.length,
        });
      } catch {
        setRetrieveResult({
          status: 'copy_failed',
          code: item.code,
          deviceName: item.deviceName,
          length: item.content.length,
        });
      }

      if (!canUseCloud) {
        saveLocalEntry({
          id: `local-${item.code}`,
          code: item.code,
          content: item.content,
          deviceName: item.deviceName,
          createdAt: (item.createdAt || new Date()).toISOString(),
          local: true,
        });
      }
    } catch (error) {
      console.warn('Could not retrieve clipboard:', error?.code || error?.message || error);
      setRetrieveError('Could not look up that code. Check your connection and try again.');
    } finally {
      setRetrieveBusy(false);
    }
  };

  const handleView = async (event) => {
    event.preventDefault();
    if (viewBusy) return;
    setViewError('');
    setViewed(null);
    setViewCopied(false);

    const code = viewId.trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) {
      setViewError('Enter the 6-character code.');
      return;
    }

    setViewBusy(true);
    try {
      const snapshot = await getDocs(
        query(collection(db, 'clipboards'), where('clipboard_id', '==', code)),
      );
      if (snapshot.empty) {
        setViewError('No clipboard was found with that code. Check the code and try again.');
        return;
      }
      const item = mapClipboard(snapshot.docs[0]);
      setViewed(item);
      if (!canUseCloud) {
        saveLocalEntry({
          id: `local-${item.code}`,
          code: item.code,
          content: item.content,
          deviceName: item.deviceName,
          createdAt: (item.createdAt || new Date()).toISOString(),
          local: true,
        });
      }
    } catch (error) {
      console.warn('Could not view clipboard:', error?.code || error?.message || error);
      setViewError('Could not look up that code. Check your connection and try again.');
    } finally {
      setViewBusy(false);
    }
  };

  const handleCopyItem = async (item) => {
    try {
      await copyToClipboard(item.content);
      flashCopied(item.id);
    } catch {
      setRecentError('Could not copy that clipboard. Open it in Preview and copy the text manually.');
    }
  };

  const handleCopyViewed = async () => {
    if (!viewed) return;
    try {
      await copyToClipboard(viewed.content);
      setViewCopied(true);
      window.setTimeout(() => setViewCopied(false), 2000);
    } catch {
      setViewError('Could not copy automatically. Select the text in the preview and copy it.');
    }
  };

  const handlePreviewRecent = (item) => {
    setViewId(item.code);
    setViewed(item);
    setViewError('');
    setViewCopied(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const recentCountLabel = useMemo(() => {
    if (recentLoading) return '';
    return recent.length === 1 ? '1 clipboard' : `${recent.length} clipboards`;
  }, [recent.length, recentLoading]);

  const retrieveValid = CODE_PATTERN.test(retrieveId.trim().toUpperCase());
  const viewValid = CODE_PATTERN.test(viewId.trim().toUpperCase());

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-accent">Clipboard</p>
        <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-tight text-text sm:text-[36px]">
          Clipboard <span className="font-display text-[1.08em] font-normal italic">sync</span>
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-muted sm:text-[15px]">
          Send text from one device and pick it up on another with a six-character code. No install needed.
        </p>
      </div>

      <div className="mt-7 grid items-start gap-4 lg:grid-cols-3">
        {/* Send */}
        <Card className="p-5">
          <CardHeading
            icon={Send}
            title="Send"
            description="Create a code for whatever you copy here."
          />
          <form onSubmit={handleShare} className="mt-5 space-y-4" noValidate>
            <div>
              <Label htmlFor="clipboard-device">Device name</Label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle">
                  {isMobileDevice(deviceName) ? (
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Monitor className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <Input
                  id="clipboard-device"
                  value={deviceName}
                  onChange={(event) => setDeviceName(event.target.value)}
                  maxLength={40}
                  className="pl-9"
                  placeholder="This device"
                />
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor="clipboard-content">Content</Label>
                <span className="text-[11.5px] text-subtle tabular-nums">
                  {newContent.length.toLocaleString()} {newContent.length === 1 ? 'character' : 'characters'}
                </span>
              </div>
              <Textarea
                id="clipboard-content"
                value={newContent}
                onChange={(event) => {
                  setNewContent(event.target.value);
                  if (sendError) setSendError('');
                }}
                placeholder="Paste or type the text you want to move…"
                rows={5}
                aria-invalid={Boolean(sendError)}
                aria-describedby={sendError ? 'clipboard-send-error' : undefined}
                className="mt-1.5 min-h-[132px] resize-y font-mono text-[13px] leading-relaxed"
              />
            </div>

            {sendError && <FieldError id="clipboard-send-error">{sendError}</FieldError>}

            <Button type="submit" className="w-full" disabled={sending || !newContent.trim()}>
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {sending ? 'Creating code…' : 'Create code'}
            </Button>
          </form>

          {shared && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 rounded-lg border border-success/30 bg-success/10 p-3.5"
            >
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-text">
                <Check className="h-4 w-4 text-success" aria-hidden="true" />
                Code ready
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-center font-mono text-[19px] font-semibold tracking-[0.28em] text-text">
                  {shared.code}
                </code>
                <Button variant="secondary" size="sm" onClick={handleCopyCode} aria-live="polite" className="h-10">
                  {codeCopied ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {codeCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
                Enter this code on your other device to copy the text there.
              </p>
            </div>
          )}
        </Card>

        {/* Retrieve */}
        <Card className="p-5">
          <CardHeading
            icon={ClipboardIcon}
            title="Retrieve"
            description="Enter a code to copy its text straight to this device."
          />
          <form onSubmit={handleRetrieve} className="mt-5 space-y-4" noValidate>
            <CodeInput
              id="clipboard-retrieve-code"
              label="Clipboard code"
              value={retrieveId}
              onChange={(value) => {
                setRetrieveId(value);
                if (retrieveError) setRetrieveError('');
                if (retrieveResult) setRetrieveResult(null);
              }}
              disabled={retrieveBusy}
              invalid={Boolean(retrieveError)}
              describedBy={retrieveError ? 'clipboard-retrieve-error' : undefined}
            />

            {retrieveError && <FieldError id="clipboard-retrieve-error">{retrieveError}</FieldError>}

            {retrieveResult && (
              <div
                role="status"
                aria-live="polite"
                className={cn(
                  'rounded-lg border px-3.5 py-3 text-[13px] leading-relaxed',
                  retrieveResult.status === 'copied'
                    ? 'border-success/30 bg-success/10 text-text'
                    : 'border-warning/30 bg-warning/10 text-text',
                )}
              >
                <p className="flex items-start gap-2">
                  {retrieveResult.status === 'copied' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  )}
                  <span>
                    {retrieveResult.status === 'copied'
                      ? `Copied ${retrieveResult.length.toLocaleString()} ${
                          retrieveResult.length === 1 ? 'character' : 'characters'
                        } from ${retrieveResult.deviceName}. Paste it wherever you need it.`
                      : `Found ${retrieveResult.code} from ${retrieveResult.deviceName}, but this browser blocked automatic copying. Use Preview to see the text and copy it there.`}
                  </span>
                </p>
              </div>
            )}

            <Button type="submit" variant="secondary" className="w-full" disabled={retrieveBusy || !retrieveValid}>
              {retrieveBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {retrieveBusy ? 'Looking up code…' : 'Retrieve and copy'}
            </Button>
          </form>

          <p className="mt-4 border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted">
            Codes are six letters and numbers. They stay valid until you create a new clipboard with that code, so
            treat them like a shared secret.
          </p>
        </Card>

        {/* Preview */}
        <Card className="p-5">
          <CardHeading
            icon={Eye}
            title="Preview"
            description="Look up a code and read its text before copying."
          />
          <form onSubmit={handleView} className="mt-5 space-y-4" noValidate>
            <CodeInput
              id="clipboard-view-code"
              label="Clipboard code"
              value={viewId}
              onChange={(value) => {
                setViewId(value);
                if (viewError) setViewError('');
                if (viewed) setViewed(null);
              }}
              disabled={viewBusy}
              invalid={Boolean(viewError)}
              describedBy={viewError ? 'clipboard-view-error' : undefined}
            />

            {viewError && <FieldError id="clipboard-view-error">{viewError}</FieldError>}

            <Button type="submit" variant="secondary" className="w-full" disabled={viewBusy || !viewValid}>
              {viewBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              {viewBusy ? 'Looking up code…' : 'View content'}
            </Button>
          </form>

          {viewed && (
            <div className="mt-4 rounded-lg border border-border bg-surface-2/50">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium text-text">
                    From {viewed.deviceName}
                    {viewed.createdAt ? ` · ${formatDateTime(viewed.createdAt)}` : ''}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={handleCopyViewed} aria-live="polite" className="px-2.5">
                  {viewCopied ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {viewCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words px-3 py-3 font-mono text-[12.5px] leading-relaxed text-text">
                {viewed.content}
              </pre>
            </div>
          )}
        </Card>
      </div>

      {/* Recent */}
      <section className="mt-8" aria-labelledby="clipboard-recent-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="clipboard-recent-heading" className="text-[17px] font-semibold tracking-tight text-text">
              Recent
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              {canUseCloud
                ? 'Clipboards you created with this account, newest first.'
                : 'Clipboards you created or opened on this device.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {recentCountLabel && <span className="text-[12.5px] text-subtle tabular-nums">{recentCountLabel}</span>}
            {canUseCloud && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setRecentAttempt((value) => value + 1)}
                aria-label="Refresh recent clipboards"
                title="Refresh"
              >
                <RefreshCw className={cn('h-4 w-4', recentLoading && 'animate-spin')} aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>

        <Card className="mt-3 overflow-hidden">
          {recentError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-danger/10 px-4 py-3 text-[13px] text-danger sm:px-5"
            >
              <span className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {recentError}
              </span>
              <Button variant="secondary" size="sm" onClick={() => setRecentAttempt((value) => value + 1)}>
                Try again
              </Button>
            </div>
          )}

          {recentLoading ? (
            <div aria-hidden="true" className="divide-y divide-border">
              {[0, 1].map((row) => (
                <div key={row} className="flex items-start gap-3 px-4 py-4 sm:px-5">
                  <div className="h-8 w-8 animate-pulse rounded-lg bg-surface-2" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-1/3 animate-pulse rounded bg-surface-2" />
                    <div className="h-3 w-3/4 animate-pulse rounded bg-surface-2" />
                  </div>
                </div>
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted">
                <ClipboardIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-semibold tracking-tight text-text">Nothing here yet</h3>
              <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted">
                Create a code in Send and it will show up here with a quick copy button.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((item) => (
                <RecentRow
                  key={item.id || item.code}
                  item={item}
                  copied={copiedId === item.id}
                  onCopy={handleCopyItem}
                  onPreview={handlePreviewRecent}
                />
              ))}
            </ul>
          )}
        </Card>

        {!canUseCloud && (
          <p className="mt-3 text-[12.5px] leading-relaxed text-subtle">
            Recent items are kept in this browser until you create an account.{' '}
            <Link to="/login" className="font-medium text-accent underline underline-offset-4">
              Sign in
            </Link>{' '}
            to keep them across devices.
          </p>
        )}
      </section>
    </div>
  );
}

export default function Clipboard() {
  return (
    <ClipboardErrorBoundary>
      <ClipboardPage />
    </ClipboardErrorBoundary>
  );
}
