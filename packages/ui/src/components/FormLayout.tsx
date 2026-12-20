import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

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

/** The form's action bar: full-width stacked buttons on phones, split start/end from sm. */
export function FormActions({ sticky = true, start, end, className, ...props }: FormActionsProps) {
  return (
    <div
      className={cn(
        'z-10 flex flex-col-reverse gap-2 border-t border-border bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6',
        '[&_button]:w-full sm:[&_button]:w-auto',
        sticky && 'sticky bottom-0 shadow-[0_-6px_10px_-8px_var(--color-overlay)]',
        className,
      )}
      {...props}
    >
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">{start}</div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">{end}</div>
    </div>
  );
}
