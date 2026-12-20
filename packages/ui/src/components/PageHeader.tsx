import type { LucideIcon } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { PageHeaderHelpContext } from '../lib/pageHeaderHelp.js';

/**
 * Several headers can be mounted on one screen (a layout header above a child page header). Only
 * the last one in document order, the innermost, renders the help slot so a route shows one button.
 */
const headerEls = new Set<HTMLElement>();
const listeners = new Set<() => void>();
function notifyHeaders() {
  listeners.forEach((fn) => fn());
}
function isLastHeader(el: HTMLElement | null): boolean {
  if (!el) return false;
  let last: HTMLElement | null = null;
  headerEls.forEach((candidate) => {
    if (!last || last.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) last = candidate;
  });
  return last === el;
}

export interface PageHeaderProps {
  title: string;
  description?: string;
  /** Legacy slot, rendered where it always was (right of the title). */
  actions?: ReactNode;
  className?: string;
  /** Rendered above the title. */
  breadcrumbs?: ReactNode;
  /** Right-most action; at most one per view. */
  primaryAction?: ReactNode;
  /** Left of the primary action; callers usually pass a "More" menu. */
  secondaryActions?: ReactNode;
  /** Chips or inline facts under the title. */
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
  icon: Icon,
}: PageHeaderProps) {
  const providedHelp = useContext(PageHeaderHelpContext);
  const rootRef = useRef<HTMLDivElement>(null);
  const [innermost, setInnermost] = useState(false);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    headerEls.add(el);
    const update = () => setInnermost(isLastHeader(el));
    listeners.add(update);
    notifyHeaders();
    return () => {
      headerEls.delete(el);
      listeners.delete(update);
      notifyHeaders();
    };
  }, []);
  const help = innermost ? providedHelp : null;
  const hasActions = Boolean(actions || secondaryActions || primaryAction || help);
  return (
    <div ref={rootRef} className={cn('flex flex-col gap-3', className)}>
      {breadcrumbs ? <div>{breadcrumbs}</div> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary"
            >
              <Icon className="h-5 w-5" />
            </span>
          ) : null}
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight text-text">{title}</h1>
            {description ? <p className="text-base text-text-muted">{description}</p> : null}
            {meta ? <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div> : null}
          </div>
        </div>
        {hasActions ? (
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
            {actions}
            {secondaryActions}
            {help}
            {primaryAction}
          </div>
        ) : null}
      </div>
      {tabs ? <div>{tabs}</div> : null}
    </div>
  );
}
