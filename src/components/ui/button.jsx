import React from 'react';
import { cn } from '../../lib/utils';

const VARIANT_CLASSES = {
  default: 'bg-accent text-accent-fg hover:bg-accent/90 shadow-sm',
  primary: 'bg-accent text-accent-fg hover:bg-accent/90 shadow-sm',
  secondary: 'border border-border bg-surface-2 text-text hover:border-border-strong hover:bg-surface-3',
  outline: 'border border-border bg-transparent text-text hover:border-border-strong hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-text',
  destructive: 'border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
  danger: 'bg-danger text-white hover:bg-danger/90',
  link: 'h-auto p-0 text-accent underline-offset-4 hover:underline',
};

const SIZE_CLASSES = {
  default: 'h-10 px-4 text-sm',
  sm: 'h-8 px-3 text-[13px]',
  lg: 'h-11 px-5 text-[15px]',
  icon: 'h-9 w-9',
  'icon-sm': 'h-8 w-8',
};

const Button = React.forwardRef(
  ({ className, variant = 'default', size = 'default', type = 'button', children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.default,
        SIZE_CLASSES[size] ?? SIZE_CLASSES.default,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  ),
);

Button.displayName = 'Button';

export { Button };
