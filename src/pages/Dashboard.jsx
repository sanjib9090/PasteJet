import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { auth, db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Badge } from '../components/ui/badge';
import { isPasswordProtected } from '../lib/passwords';
import { getLanguageLabel } from '../lib/languages';
import { formatDate, toDate } from '../lib/dates';
import { copyToClipboard } from '../lib/clipboard';
import {
  getAuthProviderLabel,
  getUserDisplayName,
  getUserEmail,
  getUserInitial,
  isLocalGuest,
} from '../lib/user';
import { cn } from '../lib/utils';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'public', label: 'Public' },
  { value: 'unlisted', label: 'Unlisted' },
  { value: 'protected', label: 'Protected' },
];

const LINK_BUTTON_CLASSES =
  'inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-surface-2 px-3 text-[13px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

function mapPaste(snapshot) {
  const data = snapshot.data() || {};
  return {
    id: snapshot.id,
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Untitled paste',
    language: typeof data.language === 'string' && data.language ? data.language : 'text',
    visibility: data.visibility === 'unlisted' ? 'unlisted' : 'public',
    customUrl: typeof data.custom_url === 'string' ? data.custom_url : '',
    views: Number.isFinite(Number(data.views)) ? Number(data.views) : 0,
    createdAt: toDate(data.created_date ?? data.created_at),
    expiresAt: toDate(data.expires_at),
    protected: isPasswordProtected(data),
  };
}

function StatTile({ label, value, loading }) {
  return (
    <Card className="p-4">
      <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-subtle">{label}</dt>
      <dd className="mt-2 text-[26px] font-semibold leading-none tracking-tight text-text tabular-nums">
        {loading ? (
          <>
            <span aria-hidden="true" className="inline-block h-6 w-10 animate-pulse rounded bg-surface-3" />
            <span className="sr-only">Loading</span>
          </>
        ) : (
          value
        )}
      </dd>
    </Card>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="divide-y divide-border">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="h-4 w-2/5 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-surface-2" />
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-8 w-24 animate-pulse rounded-lg bg-surface-2" />
            <div className="h-8 w-16 animate-pulse rounded-lg bg-surface-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, children }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-base font-semibold tracking-tight text-text">{title}</h2>
      <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted">{description}</p>
      {children && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  );
}

export default function Dashboard() {
  const { user, isFullAccount, signOut, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [pastes, setPastes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [copyFailedId, setCopyFailedId] = useState(null);
  const [actionError, setActionError] = useState('');

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const copyTimerRef = useRef(null);
  const localGuest = isLocalGuest(user);
  const canListPastes = Boolean(user) && !localGuest;
  const userId = user?.uid || '';

  useEffect(
    () => () => {
      window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    setConfirmingId(null);
    setActionError('');
    setLoadError('');

    if (!canListPastes || !userId) {
      setPastes([]);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    getDocs(query(collection(db, 'pastes'), where('created_by', '==', userId)))
      .then((snapshot) => {
        if (!active) return;
        const rows = snapshot.docs
          .map(mapPaste)
          .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
        setPastes(rows);
        setLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        console.error('Failed to load pastes:', error?.code || error?.message || error);
        setLoadError('Could not load your pastes. Check your connection and try again.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [canListPastes, userId, attempt]);

  const stats = useMemo(
    () =>
      pastes.reduce(
        (accumulator, paste) => {
          accumulator.total += 1;
          accumulator.views += paste.views;
          if (paste.visibility === 'public') accumulator.publicCount += 1;
          if (paste.protected) accumulator.protectedCount += 1;
          return accumulator;
        },
        { total: 0, views: 0, publicCount: 0, protectedCount: 0 },
      ),
    [pastes],
  );

  const counts = useMemo(
    () => ({
      all: stats.total,
      public: stats.publicCount,
      unlisted: stats.total - stats.publicCount,
      protected: stats.protectedCount,
    }),
    [stats],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return pastes.filter((paste) => {
      if (filter === 'public' && paste.visibility !== 'public') return false;
      if (filter === 'unlisted' && paste.visibility !== 'unlisted') return false;
      if (filter === 'protected' && !paste.protected) return false;
      if (!term) return true;
      return [
        paste.title,
        paste.language,
        getLanguageLabel(paste.language),
        paste.customUrl,
        paste.id,
      ].some((value) => String(value).toLowerCase().includes(term));
    });
  }, [pastes, filter, search]);

  const viewHref = (paste) => `/view/${encodeURIComponent(paste.customUrl || paste.id)}`;

  const handleCopy = useCallback(async (paste) => {
    window.clearTimeout(copyTimerRef.current);
    setCopyFailedId(null);
    const url = `${window.location.origin}/view/${encodeURIComponent(paste.customUrl || paste.id)}`;
    try {
      await copyToClipboard(url);
      setCopiedId(paste.id);
      copyTimerRef.current = window.setTimeout(
        () => setCopiedId((current) => (current === paste.id ? null : current)),
        2000,
      );
    } catch {
      setCopiedId(null);
      setCopyFailedId(paste.id);
      copyTimerRef.current = window.setTimeout(
        () => setCopyFailedId((current) => (current === paste.id ? null : current)),
        2500,
      );
    }
  }, []);

  const handleDelete = async (paste) => {
    if (deletingId) return;
    setDeletingId(paste.id);
    setActionError('');
    try {
      await deleteDoc(doc(db, 'pastes', paste.id));
      setPastes((current) => current.filter((item) => item.id !== paste.id));
      setConfirmingId(null);
      if (copiedId === paste.id) setCopiedId(null);
    } catch (error) {
      console.error('Failed to delete paste:', error?.code || error?.message || error);
      setActionError('Could not delete that paste. Check your connection and try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const startEditingProfile = () => {
    setNameDraft(getUserDisplayName(user));
    setProfileError('');
    setEditingProfile(true);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    const nextName = nameDraft.trim().replace(/\s+/g, ' ');
    if (!nextName) {
      setProfileError('Enter a display name.');
      return;
    }
    if (nextName.length > 50) {
      setProfileError('Keep your display name to 50 characters or fewer.');
      return;
    }
    if (!auth?.currentUser) {
      setProfileError('Your session has ended. Reload the page and try again.');
      return;
    }

    setSavingName(true);
    setProfileError('');
    try {
      await updateProfile(auth.currentUser, { displayName: nextName });
      // Keep the profile document in sync when rules allow it; the auth
      // profile above is the source of truth for the interface.
      try {
        await setDoc(
          doc(db, 'users', auth.currentUser.uid),
          { displayName: nextName, email: auth.currentUser.email || null, updated_at: new Date() },
          { merge: true },
        );
      } catch (error) {
        console.warn('Profile document was not updated:', error?.code || error?.message || error);
      }
      refreshUser();
      setEditingProfile(false);
    } catch (error) {
      console.error('Failed to update profile:', error?.code || error?.message || error);
      setProfileError('Could not update your name. Try again.');
    } finally {
      setSavingName(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      console.warn('Sign out failed:', error?.code || error);
    }
    navigate('/');
  };

  const goToLogin = () => navigate('/login', { state: { from: '/dashboard' } });

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Card className="animate-fade-up">
          <EmptyState
            icon={LogIn}
            title="Sign in to open your dashboard"
            description="Your dashboard keeps track of the pastes tied to your account. You can keep pasting without an account at any time."
          >
            <Button onClick={goToLogin}>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in
            </Button>
            <Button variant="secondary" onClick={() => navigate('/')}>
              Back to PasteJet
            </Button>
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-accent">Dashboard</p>
          <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight text-text sm:text-[34px]">
            Your <span className="font-display text-[1.08em] font-normal italic">pastes</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Track views, copy links and clean up what you no longer need.
          </p>
        </div>
        <Button onClick={() => navigate('/')} className="self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          New paste
        </Button>
      </div>

      <dl className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Total pastes" value={stats.total} loading={loading} />
        <StatTile label="Total views" value={stats.views} loading={loading} />
        <StatTile label="Public" value={stats.publicCount} loading={loading} />
        <StatTile label="Protected" value={stats.protectedCount} loading={loading} />
      </dl>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {actionError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError('')}
                aria-label="Dismiss error"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-danger/80 hover:bg-danger/10 hover:text-danger"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border bg-surface-2/30 p-4 sm:p-5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search title, language or link"
                  aria-label="Search pastes"
                  className="bg-surface pl-9 pr-9"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label="Filter pastes"
                className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-2/60 p-1 sm:inline-flex sm:self-start"
              >
                {FILTERS.map((option) => {
                  const active = filter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(option.value)}
                      className={cn(
                        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                        active ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text',
                      )}
                    >
                      {option.label}
                      <span
                        className={cn(
                          'tabular-nums text-[11.5px]',
                          active ? 'text-subtle' : 'text-subtle',
                        )}
                      >
                        {loading ? '' : counts[option.value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {localGuest ? (
              <EmptyState
                icon={LogIn}
                title="Sign in to keep a dashboard"
                description="You are using a temporary session on this device, so your pastes are not listed here yet. Sign in to track everything you create."
              >
                <Button onClick={goToLogin}>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Sign in
                </Button>
              </EmptyState>
            ) : loading ? (
              <ListSkeleton />
            ) : loadError ? (
              <EmptyState icon={AlertCircle} title="Could not load your pastes" description={loadError}>
                <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Try again
                </Button>
              </EmptyState>
            ) : pastes.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No pastes yet"
                description="Create your first paste and it will show up here with its link, visibility and view count."
              >
                <Button onClick={() => navigate('/')}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create a paste
                </Button>
              </EmptyState>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No matches"
                description="Nothing here matches your search and filter. Try a different term or show everything."
              >
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  Clear filters
                </Button>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {filtered.map((paste) => {
                  const href = viewHref(paste);
                  const expired = Boolean(paste.expiresAt && paste.expiresAt.getTime() <= Date.now());
                  const confirming = confirmingId === paste.id;
                  const deleting = deletingId === paste.id;
                  const copied = copiedId === paste.id;
                  const copyFailed = copyFailedId === paste.id;

                  return (
                    <li
                      key={paste.id}
                      className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-surface-2/30 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <Link
                            to={href}
                            className="min-w-0 break-words text-[15px] font-medium leading-snug text-text underline-offset-4 transition-colors hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                          >
                            {paste.title}
                          </Link>
                          <Badge variant="secondary">
                            {paste.visibility === 'unlisted' ? (
                              <EyeOff className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Globe className="h-3 w-3" aria-hidden="true" />
                            )}
                            {paste.visibility === 'unlisted' ? 'Unlisted' : 'Public'}
                          </Badge>
                          {paste.protected && (
                            <Badge variant="warning">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Protected
                            </Badge>
                          )}
                          {expired && <Badge variant="danger">Expired</Badge>}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12.5px] text-muted">
                          {paste.createdAt && (
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
                              {formatDate(paste.createdAt)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5">
                            <Eye className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
                            {paste.views} {paste.views === 1 ? 'view' : 'views'}
                          </span>
                          <span>{getLanguageLabel(paste.language)}</span>
                          {paste.expiresAt && !expired && (
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
                              Expires {formatDate(paste.expiresAt)}
                            </span>
                          )}
                          {paste.customUrl && (
                            <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11.5px]">
                              <Link2 className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
                              <span className="truncate">/view/{paste.customUrl}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {confirming ? (
                          <>
                            <span className="mr-1 text-[12.5px] text-muted">Delete this paste?</span>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => handleDelete(paste)}
                              disabled={deleting}
                            >
                              {deleting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Delete
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmingId(null)}
                              disabled={deleting}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCopy(paste)}
                              aria-live="polite"
                              className={cn(
                                'px-2.5',
                                copied && 'text-success hover:text-success',
                                copyFailed && 'text-danger hover:text-danger',
                              )}
                            >
                              {copied ? (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : copyFailed ? (
                                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {copied ? 'Copied' : copyFailed ? 'Copy failed' : 'Copy link'}
                            </Button>
                            <Link to={href} className={LINK_BUTTON_CLASSES}>
                              Open
                            </Link>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => {
                                setActionError('');
                                setConfirmingId(paste.id);
                              }}
                              aria-label={`Delete ${paste.title}`}
                              title="Delete paste"
                              className="text-muted hover:bg-danger/10 hover:text-danger"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {!loading && !loadError && pastes.length > 0 && (
            <p className="mt-3 px-1 text-[12.5px] text-subtle" aria-live="polite">
              Showing {filtered.length} of {pastes.length} {pastes.length === 1 ? 'paste' : 'pastes'}.
            </p>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            {isFullAccount ? (
              <>
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 text-sm font-semibold text-text"
                  >
                    {getUserInitial(user)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-text">{getUserDisplayName(user)}</p>
                    <p className="truncate text-[12.5px] text-muted">{getUserEmail(user)}</p>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <Badge variant="secondary">{getAuthProviderLabel(user)}</Badge>
                </div>

                <div className="mt-4 border-t border-border pt-4">
                  {editingProfile ? (
                    <form onSubmit={handleSaveProfile} className="space-y-2.5" noValidate>
                      <Label htmlFor="display-name">Display name</Label>
                      <Input
                        id="display-name"
                        value={nameDraft}
                        onChange={(event) => {
                          setNameDraft(event.target.value);
                          if (profileError) setProfileError('');
                        }}
                        maxLength={50}
                        autoComplete="name"
                        aria-invalid={Boolean(profileError)}
                        aria-describedby={profileError ? 'display-name-error' : undefined}
                        autoFocus
                      />
                      {profileError && (
                        <p
                          id="display-name-error"
                          role="alert"
                          className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-danger"
                        >
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{profileError}</span>
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <Button type="submit" size="sm" disabled={savingName}>
                          {savingName ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingProfile(false);
                            setProfileError('');
                          }}
                          disabled={savingName}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button variant="secondary" size="sm" onClick={startEditingProfile}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit name
                      </Button>
                      <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={signingOut}>
                        {signingOut ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Sign out
                      </Button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-2 text-muted">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 className="mt-3 text-sm font-semibold text-text">Keep your work with you</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                  You are using PasteJet without an account. Your pastes are saved in this browser. Sign in to
                  keep them across devices and host your own CodeLab rooms. Anything you made here stays yours.
                </p>
                <Button size="sm" className="mt-4" onClick={goToLogin}>
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign in
                </Button>
              </>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-text">Quick links</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Jump straight to the other tools.
            </p>
            <div className="mt-3 flex flex-col gap-1">
              <Link
                to="/"
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                Paste
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                to="/clipboard"
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                Clipboard
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
