import React from 'react';
import { cn } from '../../lib/utils';

const Input = React.forwardRef(({ className, type = 'text', ...props }, ref) => (
  <input
    type={type}
    ref={ref}
    className={cn(
      'flex h-10 w-full rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-sm text-text transition-colors',
      'placeholder:text-subtle',
      'focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20',
      'disabled:cursor-not-allowed disabled:opacity-50',
      'file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-accent',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export { Input };
