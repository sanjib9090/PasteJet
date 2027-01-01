import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Styled native <select>. Native controls keep keyboard, screen-reader and
 * mobile behaviour intact, and work inside forms without extra state.
 */
const Select = React.forwardRef(({ className, containerClassName, children, ...props }, ref) => (
  <div className={cn('relative w-full', containerClassName)}>
    <select
      ref={ref}
      className={cn(
        'h-9 w-full appearance-none rounded-lg border border-border bg-surface-2/60 pl-3 pr-8 text-sm text-text transition-colors',
        'hover:border-border-strong focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
      aria-hidden="true"
    />
  </div>
));
Select.displayName = 'Select';

export { Select };
export default Select;
