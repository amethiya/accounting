import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

/** A keyboard shortcut hint, e.g. `<Kbd>Ctrl</Kbd> <Kbd>K</Kbd>`. */
export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-border-strong bg-surface-muted px-1 font-sans text-[11px] font-medium text-text-muted',
        className,
      )}
      {...props}
    />
  );
}
