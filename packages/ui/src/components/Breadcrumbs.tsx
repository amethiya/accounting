import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface BreadcrumbItem {
  label: ReactNode;
  to?: string;
}

export interface BreadcrumbLinkProps {
  to: string;
  className?: string;
  children: ReactNode;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  /** The portal's router link; packages/ui has no router. */
  linkComponent: ComponentType<BreadcrumbLinkProps>;
  className?: string;
}

const LINK = 'rounded-sm text-text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Trail of parents ending in the current page (not a link). Below md only a back link to the parent shows. */
export function Breadcrumbs({ items, linkComponent: Link, className }: BreadcrumbsProps) {
  const text = useUiText();
  if (items.length === 0) return null;
  const parent = [...items].slice(0, -1).reverse().find((i) => i.to);
  return (
    <nav aria-label={text.breadcrumbs.label} className={cn('text-sm', className)}>
      {parent?.to ? (
        <Link to={parent.to} className={cn(LINK, 'inline-flex items-center gap-1 md:hidden')}>
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          <span>{typeof parent.label === 'string' ? text.breadcrumbs.back({ label: parent.label }) : parent.label}</span>
        </Link>
      ) : null}
      <ol className={cn('flex-wrap items-center gap-1.5', parent?.to ? 'hidden md:flex' : 'flex')}>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1.5">
              {last || !item.to ? (
                <span aria-current={last ? 'page' : undefined} className={cn(last ? 'font-medium text-text' : 'text-text-muted')}>
                  {item.label}
                </span>
              ) : (
                <Link to={item.to} className={LINK}>
                  {item.label}
                </Link>
              )}
              {last ? null : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-text-subtle" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
