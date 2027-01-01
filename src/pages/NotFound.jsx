import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, LayoutDashboard } from 'lucide-react';
import { Button } from '../components/ui/button';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex min-h-[62vh] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-accent">Error 404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-text sm:text-4xl">
        This page doesn&rsquo;t exist.
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        The link may be broken, or the page moved. Head back to the editor and create something worth sharing.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <Button onClick={() => navigate('/')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          New paste
        </Button>
        <Button variant="secondary" onClick={() => navigate('/dashboard')}>
          <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          Dashboard
        </Button>
      </div>
    </div>
  );
}
