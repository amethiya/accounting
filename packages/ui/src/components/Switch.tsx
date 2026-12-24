import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

export type SwitchProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>;

/** An on/off switch: a native checkbox underneath, so the keyboard and screen readers work as usual. */
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(({ className, ...props }, ref) => (
  <span className={cn('relative inline-flex h-5 w-9 shrink-0', className)}>
    <input
      ref={ref}
      type="checkbox"
      role="switch"
      className={cn(
        'peer h-5 w-9 cursor-pointer appearance-none rounded-full bg-border-strong transition-colors checked:bg-primary',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:cursor-not-allowed disabled:opacity-50',
      )}
      {...props}
    />
    <span aria-hidden="true" className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-surface shadow-xs transition-transform peer-checked:translate-x-4" />
  </span>
));
Switch.displayName = 'Switch';
