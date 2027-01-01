import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui/button';

/**
 * Route guard for features that are keyed by the user's email address
 * (CodeLab rooms). Guests are asked to sign in with Google or GitHub.
 */
export default function RequireAccount({ children }) {
  const { user, isFullAccount } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isFullAccount) return children;

  const from = `${location.pathname}${location.search}`;

  return (
    <div className="mx-auto flex min-h-[62vh] w-full max-w-lg flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-2 text-accent">
        <Users className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-5 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">
        {user ? 'Guest session' : 'Account required'}
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
        CodeLab needs a <span className="font-display text-[1.1em] font-normal italic">real</span> account.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {user
          ? 'Rooms are tied to your email address so other people can invite you and recognise your edits. Sign in with Google or GitHub — pastes you made as a guest come along if you upgrade.'
          : 'Sign in with Google or GitHub to create a room, invite collaborators and edit together in real time.'}
      </p>
      <Button
        size="lg"
        className="mt-6"
        onClick={() => navigate('/login', { state: { from } })}
      >
        <LogIn className="h-4 w-4" aria-hidden="true" />
        Sign in to continue
      </Button>
    </div>
  );
}
