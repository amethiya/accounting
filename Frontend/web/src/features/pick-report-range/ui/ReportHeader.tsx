import type { ReactNode } from 'react';

export interface ReportHeaderProps {
  /** The period or as-of chip (`ReportPeriodMeta`) and any other facts. */
  meta?: ReactNode;
  /** Report actions (favourite, export, print), at the end of the row; wraps below on a phone. */
  actions?: ReactNode;
}

/**
 * The first row of a report that sits inside a section: the period on the left, the report's actions on the
 * right. The section's title band already names the open report, so it is not repeated here.
 */
export function ReportHeader({ meta, actions }: ReportHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-2">{meta}</div>
      {actions}
    </div>
  );
}
