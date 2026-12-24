import { Children, Fragment, isValidElement, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';

import { Button } from './Button.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface FormSectionProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned helper beside the title (a hint, a link). */
  aside?: ReactNode;
}

/** A titled group of fields in a long entry screen; consecutive sections are divided by a top border. */
export function FormSection({ title, description, aside, className, children, ...props }: FormSectionProps) {
  return (
    <section className={cn('flex flex-col gap-4 border-t border-border py-6 first:border-t-0 first:pt-0', className)} {...props}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-text">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-text-muted">{description}</p> : null}
        </div>
        {aside ? <div className="shrink-0 text-sm text-text-muted">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

const COLUMNS: Record<1 | 2 | 3, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-3',
};

/** Responsive field grid: one column below md. */
export function FormGrid({ columns = 2, className, ...props }: HTMLAttributes<HTMLDivElement> & { columns?: 1 | 2 | 3 }) {
  return <div className={cn('grid gap-x-4 gap-y-4', COLUMNS[columns], className)} {...props} />;
}

export interface FormActionsProps extends HTMLAttributes<HTMLDivElement> {
  /** Stick to the bottom of the scroll area (default true). */
  sticky?: boolean;
  /** Secondary actions on the left (e.g. Cancel). */
  start?: ReactNode;
  /** Primary actions on the right (Save draft, primary). */
  end?: ReactNode;
}

/** How many buttons a slot holds, looking through fragments. */
function countOf(node: ReactNode): number {
  return Children.toArray(node).reduce<number>((n, child) => n + (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment ? countOf(child.props.children) : 1), 0);
}

/**
 * The form's action bar. From sm: Cancel on the left, the save buttons on the right. On a phone the bar is one line: the
 * main button (the last one in `end`), with anything beyond two buttons behind "More options".
 */
export function FormActions({ sticky = true, start, end, className, ...props }: FormActionsProps) {
  const text = useUiText().formActions;
  const [all, setAll] = useState(false);
  const crowded = countOf(start) + countOf(end) > 2;
  const folded = crowded && !all;
  return (
    <div
      className={cn(
        'z-10 flex gap-2 border-t border-border bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6',
        crowded && all ? 'flex-col-reverse' : 'flex-row items-center',
        '[&_button]:w-full sm:[&_button]:w-auto',
        sticky && 'sticky bottom-0 shadow-[0_-6px_10px_-8px_var(--color-overlay)]',
        className,
      )}
      {...props}
    >
      {crowded ? (
        <div className={cn('sm:hidden', folded && 'shrink-0')}>
          <Button type="button" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? text.fewer : text.more}
          </Button>
        </div>
      ) : null}
      {start ? <div className={cn('flex min-w-0 flex-col-reverse gap-2 sm:flex-row sm:items-center', !all && 'max-sm:flex-1', folded && 'max-sm:hidden')}>{start}</div> : null}
      <div className={cn('flex min-w-0 flex-col-reverse gap-2 sm:ml-auto sm:flex-row sm:items-center', !all && 'max-sm:flex-1', folded && 'max-sm:[&>*:not(:last-child)]:hidden')}>{end}</div>
    </div>
  );
}
