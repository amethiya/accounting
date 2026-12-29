import type { LucideIcon } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { PageHeaderDefaultsContext } from '../lib/pageHeaderDefaults.js';
import { PageHeaderHelpContext } from '../lib/pageHeaderHelp.js';

/**
 * Several headers can be mounted on one screen (a layout header above a child page header). Only
 * the last one in document order, the innermost, renders the help slot so a route shows one button,
 * and only the first draws the path.
 */
const headerEls = new Set<HTMLElement>();
const listeners = new Set<() => void>();
function notifyHeaders() {
  listeners.forEach((fn) => fn());
}
function isEdgeHeader(el: HTMLElement, edge: 'first' | 'last'): boolean {
  const beyond = edge === 'first' ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  return [...headerEls].every((other) => other === el || !(el.compareDocumentPosition(other) & beyond));
}

/** Buttons on the band take the band's colours (the doubled attribute lets a kind win over the general rule). Menus and dialogs they open are portalled out, so they keep their own. */
const ON_BAND = [
  '[&_[data-variant]]:border-header-border [&_[data-variant]]:bg-transparent [&_[data-variant]]:text-header-foreground',
  'hover:[&_[data-variant]]:bg-header-hover [&_[data-variant]]:ring-offset-header focus-visible:[&_[data-variant]]:ring-header-foreground',
  '[&_[data-variant=primary][data-variant]]:border-transparent [&_[data-variant=primary][data-variant]]:bg-header-action [&_[data-variant=primary][data-variant]]:text-header-action-foreground',
  'hover:[&_[data-variant=primary][data-variant]]:bg-header-action hover:[&_[data-variant=primary][data-variant]]:opacity-90',
  '[&_[data-variant=ghost][data-variant]]:border-transparent',
  '[&_[data-variant=danger][data-variant]]:border-transparent [&_[data-variant=danger][data-variant]]:bg-danger [&_[data-variant=danger][data-variant]]:text-danger-foreground',
  'hover:[&_[data-variant=danger][data-variant]]:bg-danger',
].join(' ');

export interface PageHeaderProps {
  title: string;
  description?: string;
  /** Legacy slot, rendered where it always was (right of the title). */
  actions?: ReactNode;
  className?: string;
  /** Rendered above the title, unless the shell draws the page's path there. */
  breadcrumbs?: ReactNode;
  /** Right-most action; at most one per view. */
  primaryAction?: ReactNode;
  /** Left of the primary action; callers usually pass a "More" menu. */
  secondaryActions?: ReactNode;
  /** Chips or inline facts, in a row under the band. */
  meta?: ReactNode;
  /** Section tab navigation, the header's bottom row. */
  tabs?: ReactNode;
  icon?: LucideIcon;
}

export function PageHeader({
  title,
  description,
  actions,
  className,
  breadcrumbs,
  primaryAction,
  secondaryActions,
  meta,
  tabs,
  icon,
}: PageHeaderProps) {
  const defaults = useContext(PageHeaderDefaultsContext);
  const Icon = icon ?? defaults.icon;
  const providedHelp = useContext(PageHeaderHelpContext);
  const rootRef = useRef<HTMLDivElement>(null);
  const [innermost, setInnermost] = useState(false);
  const [outermost, setOutermost] = useState(true);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    headerEls.add(el);
    const update = () => {
      setInnermost(isEdgeHeader(el, 'last'));
      setOutermost(isEdgeHeader(el, 'first'));
    };
    listeners.add(update);
    notifyHeaders();
    return () => {
      headerEls.delete(el);
      listeners.delete(update);
      notifyHeaders();
    };
  }, []);
  const path = defaults.path ? (outermost ? defaults.path : null) : breadcrumbs;
  const help = innermost ? providedHelp : null;
  // A lone help button sits beside the title on a phone too, instead of taking a row.
  const onlyHelp = !actions && !secondaryActions && !primaryAction;
  const hasActions = Boolean(actions || secondaryActions || primaryAction || help);
  return (
    <div ref={rootRef} className={cn('flex flex-col gap-3', className)}>
      {path ? <div>{path}</div> : null}
      <div
        className={cn(
          'flex gap-3 rounded-lg bg-header px-4 py-3 text-header-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5',
          onlyHelp ? 'items-center justify-between' : 'flex-col',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-header-tile text-header-tile-foreground">
              <Icon className="h-5 w-5" />
            </span>
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="break-words text-xl font-semibold tracking-tight">{title}</h1>
            {description ? <p className="text-sm">{description}</p> : null}
          </div>
        </div>
        {hasActions ? (
          <div className={cn('flex flex-wrap items-center gap-2 max-sm:[&>div]:contents sm:shrink-0 sm:justify-end', ON_BAND)}>
            {actions}
            {secondaryActions}
            {help}
            {primaryAction}
          </div>
        ) : null}
      </div>
      {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
      {tabs ? <div>{tabs}</div> : null}
    </div>
  );
}
