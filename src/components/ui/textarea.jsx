import React from 'react';
import { cn } from '../../lib/utils';

const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[80px] w-full rounded-lg border border-border bg-surface-2/60 px-3 py-2.5 text-sm text-text transition-colors',
      'placeholder:text-subtle',
      'focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20',
      'disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export { Textarea };
