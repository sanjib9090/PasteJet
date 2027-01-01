import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui/button';

/**
 * Route guard for features that are keyed by the user's email address
 * (CodeLab rooms). Pasting works without an account; rooms need a sign-in so
 * invites and edit history stay tied to a real identity.
 */
export default function RequireAccount({ children }) {
  const { isFullAccount } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isFullAccount) return children;

  const from = `${location.pathname}${location.search}`;
  const roomCode = new URLSearchParams(location.search).get('room');
  const safeRoomCode = roomCode && /^[A-Za-z0-9]{1,12}$/.test(roomCode) ? roomCode.toUpperCase() : '';

  return (
    <div className="relative overflow-hidden">
      <div aria-hidden="true" className="bg-grid mask-fade-b pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative mx-auto flex min-h-[62vh] w-full max-w-lg flex-col items-center justify-center px-4 py-16 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-2 text-accent shadow-sm">
          <Users className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-5 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">
          Private rooms
        </p>
        <h1 className="mt-2 text-balance text-2xl font-semibold tracking-tight text-text sm:text-3xl">
          Sign in to open <span className="font-display text-[1.1em] font-normal italic">CodeLab</span>
        </h1>
        <p className="mt-3 max-w-md text-balance text-sm leading-relaxed text-muted">
          Pasting works without an account. CodeLab rooms need a quick sign-in with Google or GitHub so invites,
          edit history and room access stay tied to you.
        </p>
        {safeRoomCode && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[12px] text-muted">
            Room <span className="font-semibold tracking-[0.16em] text-text">{safeRoomCode}</span> opens after sign in
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button size="lg" onClick={() => navigate('/login', { state: { from } })}>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in to continue
          </Button>
          <Link
            to="/"
            className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-transparent px-5 text-[15px] font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to PasteJet
          </Link>
        </div>
      </div>
    </div>
  );
}
