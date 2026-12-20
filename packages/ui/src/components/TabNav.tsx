import { Slot } from '@radix-ui/react-slot';
import { forwardRef, useEffect, useRef } from 'react';
import type { AnchorHTMLAttributes, HTMLAttributes, MutableRefObject } from 'react';

import { cn } from '../lib/cn.js';

export const TabNav = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex snap-x snap-mandatory items-center gap-1 overflow-x-auto border-b border-border',
        '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
      {...props}
    />
  ),
);
TabNav.displayName = 'TabNav';

export interface TabNavItemProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  asChild?: boolean;
  active?: boolean;
}

/**
 * A single tab. `asChild` lets the caller pass a router `<Link>` so
 * `packages/ui` never imports a router. The active tab scrolls into view.
 */
export const TabNavItem = forwardRef<HTMLAnchorElement, TabNavItemProps>(
  ({ asChild, active, className, ...props }, ref) => {
    const innerRef = useRef<HTMLAnchorElement | null>(null);

    useEffect(() => {
      if (active)
        innerRef.current?.scrollIntoView({
          block: 'nearest',
          inline: 'center',
        });
    }, [active]);

    const Comp = asChild ? Slot : 'a';
    return (
      <Comp
        ref={(node: HTMLAnchorElement | null) => {
          innerRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) (ref as MutableRefObject<HTMLAnchorElement | null>).current = node;
        }}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'shrink-0 snap-start whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          active
            ? 'border-primary text-text'
            : 'border-transparent text-text-muted hover:text-text',
          className,
        )}
        {...props}
      />
    );
  },
);
TabNavItem.displayName = 'TabNavItem';
