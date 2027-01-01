import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Github, Info, LogIn, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAuthErrorMessage } from '../lib/auth';
import { Button } from './ui/button';
import { Card } from './ui/card';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.88-3c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.38l4.01-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="h-4 w-4 animate-spin rounded-full border-2 border-border-strong border-t-accent"
    />
  );
}

/** Only allow in-app paths as post-login destinations. */
function safeRedirect(target, fallback = '/dashboard') {
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//')) return fallback;
  if (target.startsWith('/login')) return fallback;
  return target;
}

const BENEFITS = [
  'Keep your pastes on every device',
  'Host and moderate your own CodeLab rooms',
  'Pick up any paste from your dashboard',
];

export default function Login() {
  const {
    user,
    firebaseUser,
    initializing,
    isLocalGuest,
    signIn,
    redirectError,
    clearRedirectError,
    authError,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);

  // Returning from a provider or the browser back button can restore this
  // page from the back-forward cache with the old busy state still set.
  useEffect(() => {
    const handlePageShow = (event) => {
      if (!event.persisted) return;
      busyRef.current = false;
      setBusy(null);
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const nextParam = new URLSearchParams(location.search).get('next');
  const requestedFrom = location.state?.from || nextParam;
  const redirectTo = safeRedirect(requestedFrom);

  // "Continue without an account" returns to the page that opened sign-in, so
  // a shared CodeLab link still opens as a guest.
  const skipTo = requestedFrom && typeof requestedFrom === 'string' ? redirectTo : '/';

  // A full account is already signed in. Guests may still visit this page to
  // upgrade their session.
  const fullySignedIn = Boolean(firebaseUser && !firebaseUser.isAnonymous);
  if (fullySignedIn) {
    return <Navigate to={redirectTo} replace />;
  }

  const visibleError = error || redirectError || authError;
  const providerDisabled = Boolean(busy) || initializing;

  const handleProvider = async (providerId) => {
    if (busyRef.current || initializing) return;
    busyRef.current = true;
    setBusy(providerId);
    setError(null);
    clearRedirectError();
    try {
      const result = await signIn(providerId);
      if (!result.redirecting) {
        navigate(redirectTo, { replace: true });
      }
      // When redirecting, the page is leaving, so keep the busy state visible.
    } catch (err) {
      console.warn('Sign-in failed:', err?.code || err);
      busyRef.current = false;
      setError(getAuthErrorMessage(err));
      setBusy(null);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-3.5rem)] items-center justify-center overflow-hidden px-4 py-8 sm:px-6 sm:py-10">
      <div aria-hidden="true" className="bg-grid mask-fade-b pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative w-full max-w-[880px] animate-fade-up">
        <Card className="overflow-hidden shadow-lg">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,360px)]">
            <div className="p-6 pb-5 sm:p-8 sm:pb-6 lg:col-start-1 lg:row-start-1">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent-soft text-accent">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">
                  Optional account
                </p>
              </div>
              <h1 className="mt-4 text-[28px] font-semibold leading-tight tracking-tight text-text sm:text-[34px]">
                Sign in to{' '}
                <span className="font-display text-[1.08em] font-normal italic">PasteJet</span>
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
                PasteJet works without an account. Sign in to sync your work across devices and host
                CodeLab rooms. Guests can still join rooms with a code and edit, chat and talk.
              </p>
              <ul className="mt-5 space-y-2.5">
                {BENEFITS.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-2.5 text-[13px] leading-snug text-muted"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                    {benefit}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-border bg-surface-2/30 p-6 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:flex-col lg:justify-center lg:border-l lg:border-t-0">
              {user && (
                <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-accent/25 bg-accent-soft/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-text">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>
                    {isLocalGuest
                      ? 'You are in a temporary session on this device. Sign in to start saving your work to an account.'
                      : 'You are using PasteJet without an account. Sign in below and anything you have made here stays linked to you.'}
                  </span>
                </div>
              )}

              {visibleError && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{visibleError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => handleProvider('google')}
                  disabled={providerDisabled}
                >
                  {busy === 'google' ? <Spinner /> : <GoogleIcon />}
                  {busy === 'google' ? 'Connecting to Google…' : 'Continue with Google'}
                </Button>

                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => handleProvider('github')}
                  disabled={providerDisabled}
                >
                  {busy === 'github' ? <Spinner /> : <Github className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  {busy === 'github' ? 'Connecting to GitHub…' : 'Continue with GitHub'}
                </Button>
              </div>

              <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
                or
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
              </div>

              <Link
                to={skipTo}
                className="inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-transparent px-5 text-[15px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                Continue without an account
              </Link>
            </div>

            <div className="px-6 pb-6 sm:px-8 sm:pb-8 lg:col-start-1 lg:row-start-2 lg:flex lg:h-full lg:flex-col lg:justify-end lg:pt-0">
              <p className="flex items-start gap-2 border-t border-border pt-4 text-[12.5px] leading-relaxed text-muted">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>Pasting and joining CodeLab rooms work without an account.</span>
              </p>
            </div>
          </div>
        </Card>

        <div className="mt-5 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to PasteJet
          </Link>
        </div>
      </div>
    </div>
  );
}
