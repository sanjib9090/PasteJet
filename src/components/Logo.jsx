import React from 'react';

/** The PasteJet mark: two forward chevrons (a "jet") inside a rounded tile. */
export function LogoMark({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} role="img" aria-label="PasteJet">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="rgb(var(--accent))" />
      <path d="M8.2 9.6h5.9l5.4 6.4-5.4 6.4H8.2l5.4-6.4-5.4-6.4Z" fill="rgb(var(--accent-fg))" />
      <path
        d="M17.2 9.6h4.3l5 6.4-5 6.4h-4.3l5-6.4-5-6.4Z"
        fill="rgb(var(--accent-fg))"
        opacity="0.55"
      />
    </svg>
  );
}

export function Wordmark({ className = '', markClassName = 'h-8 w-8', showText = true }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={markClassName} />
      {showText && (
        <span className="text-[17px] font-semibold tracking-tight text-text">
          Paste<span className="text-muted">Jet</span>
        </span>
      )}
    </span>
  );
}
