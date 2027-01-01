import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Github, Minus, UserRound } from 'lucide-react';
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

export default function Login() {
  const {
    user,
    firebaseUser,
    isLocalGuest,
    signIn,
    continueAsGuest,
    redirectError,
    clearRedirectError,
    authError,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const nextParam = new URLSearchParams(location.search).get('next');
  const requestedFrom = location.state?.from || nextParam;
  const redirectTo = safeRedirect(requestedFrom);
  // Guests land on the composer; full accounts land on the dashboard.
  const guestRedirectTo = requestedFrom ? redirectTo : '/';

  // A full account is already signed in (guests may still visit this page to upgrade).
  const fullySignedIn = Boolean(firebaseUser && !firebaseUser.isAnonymous);
  if (fullySignedIn) {
    return <Navigate to={redirectTo} replace />;
  }

  const visibleError = error || redirectError || authError;

  const handleProvider = async (providerId) => {
    if (busy) return;
    setBusy(providerId);
    setError(null);
    clearRedirectError();
    try {
      const result = await signIn(providerId);
      if (!result.redirecting) {
        navigate(redirectTo, { replace: true });
      }
      // When redirecting, the browser is leaving — keep the busy state visible.
    } catch (err) {
      console.warn('Sign-in failed:', err?.code || err);
      setError(getAuthErrorMessage(err));
      setBusy(null);
    }
  };

  const handleGuest = async () => {
    if (busy) return;
    setBusy('guest');
    setError(null);
    clearRedirectError();
    try {
      await continueAsGuest();
      navigate(guestRedirectTo, { replace: true });
    } catch (err) {
      console.warn('Guest sign-in failed:', err?.code || err);
      setError(getAuthErrorMessage(err, 'Could not start a guest session. Please try again.'));
      setBusy(null);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-3.5rem)] items-center justify-center overflow-hidden px-4 py-12 sm:py-16">
      <div aria-hidden="true" className="bg-grid mask-fade-b pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative w-full max-w-[400px] animate-fade-up">
        <div className="mb-7 text-center">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">Accounts</p>
          <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-tight text-text sm:text-[34px]">
            Sign in to <span className="font-display text-[1.08em] font-normal italic">PasteJet</span>
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Keep your pastes, clipboard and rooms with you across devices.
          </p>
        </div>

        <Card className="p-5 shadow-lg sm:p-6">
          {user && (
            <div className="mb-5 rounded-lg border border-accent/25 bg-accent-soft px-3.5 py-3 text-[13px] leading-relaxed text-text">
              {isLocalGuest
                ? 'You are browsing as a local guest on this device. Sign in to save your work to an account.'
                : 'You are signed in as a guest. Sign in below to turn this guest session into a permanent account — your guest pastes stay yours.'}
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
              disabled={Boolean(busy)}
            >
              {busy === 'google' ? <Spinner /> : <GoogleIcon />}
              {busy === 'google' ? 'Connecting to Google…' : 'Continue with Google'}
            </Button>

            <Button
              variant="secondary"
              size="lg"
              className="w-full"
              onClick={() => handleProvider('github')}
              disabled={Boolean(busy)}
            >
              {busy === 'github' ? <Spinner /> : <Github className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {busy === 'github' ? 'Connecting to GitHub…' : 'Continue with GitHub'}
            </Button>
          </div>

          {!user && (
            <>
              <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
                or
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
              </div>

              <Button
                variant="outline"
                size="lg"
                className="w-full"
                onClick={handleGuest}
                disabled={Boolean(busy)}
              >
                {busy === 'guest' ? <Spinner /> : <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />}
                {busy === 'guest' ? 'Starting guest session…' : 'Continue as guest'}
              </Button>

              <ul className="mt-4 space-y-1.5 text-[12.5px] leading-snug text-muted">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  Create public, unlisted and private pastes
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  Send and receive clipboard text with a code
                </li>
                <li className="flex items-start gap-2">
                  <Minus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
                  CodeLab rooms need a Google or GitHub account
                </li>
              </ul>
            </>
          )}
        </Card>

        <div className="mt-6 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium text-muted transition-colors hover:text-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to PasteJet
          </Link>
        </div>
      </div>
    </div>
  );
}
