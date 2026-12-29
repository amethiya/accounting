import { Slot } from '@radix-ui/react-slot';
import { cloneElement, forwardRef, isValidElement, useEffect, useRef } from 'react';
import type { AnchorHTMLAttributes, HTMLAttributes, MutableRefObject, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export const TabNav = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex snap-x snap-mandatory items-end gap-1 overflow-x-auto border-b-2 border-primary pt-0.5',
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
  /** How many are in this list, when the caller already knows. */
  count?: number | undefined;
}

/**
 * A single tab. `asChild` lets the caller pass a router `<Link>` so
 * `packages/ui` never imports a router. The active tab scrolls into view.
 */
export const TabNavItem = forwardRef<HTMLAnchorElement, TabNavItemProps>(
  ({ asChild, active, count, className, children, ...props }, ref) => {
    const innerRef = useRef<HTMLAnchorElement | null>(null);

    useEffect(() => {
      if (active)
        innerRef.current?.scrollIntoView({
          block: 'nearest',
          inline: 'center',
        });
    }, [active]);

    const badge =
      count === undefined ? null : (
        <span className={cn('rounded-full px-1.5 text-xs font-semibold tabular-nums', active ? 'bg-header-tile text-header-tile-foreground' : 'bg-surface text-text-muted')}>
          {count}
        </span>
      );
    // Slot needs one child element, so the count goes inside the caller's link.
    const label =
      badge && asChild && isValidElement<{ children?: ReactNode }>(children) ? (
        cloneElement(children, undefined, children.props.children, badge)
      ) : badge ? (
        <>
          {children}
          {badge}
        </>
      ) : (
        children
      );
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
          'inline-flex h-10 shrink-0 snap-start items-center gap-2 whitespace-nowrap rounded-t-md border border-b-0 px-4 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          active
            ? 'border-primary bg-primary text-primary-foreground focus-visible:ring-primary-foreground'
            : 'border-border bg-surface-muted text-text-muted hover:bg-surface hover:text-text',
          className,
        )}
        {...props}
      >
        {label}
      </Comp>
    );
  },
);
TabNavItem.displayName = 'TabNavItem';
