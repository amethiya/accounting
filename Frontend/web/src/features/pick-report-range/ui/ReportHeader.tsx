import type { ReactNode } from 'react';

export interface ReportHeaderProps {
  title: string;
  description?: string | undefined;
  /** The period or as-of chip (`ReportPeriodMeta`) and any other facts. */
  meta?: ReactNode;
  /** Report actions (favourite, export, print), right of the title block; wraps below it on a phone. */
  actions?: ReactNode;
}

/**
 * The title block of a report that sits under a section header (the Accounting `PageHeader` owns the
 * page's `h1` and tabs): report name, one line of description and the period chip (report recipe,
 * design system section 10).
 */
export function ReportHeader({ title, description, meta, actions }: ReportHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight text-text">{title}</h2>
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
        {meta ? <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div> : null}
      </div>
      {actions}
    </div>
  );
}
