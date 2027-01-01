import React from 'react';
import { cn } from '../../lib/utils';

const VARIANT_CLASSES = {
  default: 'border-accent/25 bg-accent/10 text-accent',
  outline: 'border-border text-muted',
  secondary: 'border-border bg-surface-2 text-muted',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
};

const Badge = React.forwardRef(({ className, variant = 'default', ...props }, ref) => (
  <span
    ref={ref}
    className={cn(
      'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-[1.4]',
      VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.default,
      className,
    )}
    {...props}
  />
));
Badge.displayName = 'Badge';

export { Badge };
