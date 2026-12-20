import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import {
  BREAKPOINTS,
  Button,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  useMediaQuery,
} from '../../../shared/ui/index.js';

export interface ReportFilterBarProps {
  /** One line saying what the filters currently are (shown beside the button on a phone). Already formatted. */
  summary: string;
  /** The controls: range picker, view switches, checkboxes. */
  children: ReactNode;
}

/**
 * The filter strip of a report. From tablet width up the controls sit inline in a card; on a
 * phone they collapse into one line (what is applied) plus a "Filters" button that opens a
 * sheet, so the report table keeps the screen (T-0806, 360 px). The controls are mounted in one
 * place at a time; they read their values from the URL, so nothing is lost when the sheet closes.
 */
export function ReportFilterBar({ summary, children }: ReportFilterBarProps) {
  const { t } = useAccountingTranslation();
  const wide = useMediaQuery(BREAKPOINTS.md);
  const [open, setOpen] = useState(false);

  if (wide) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card md:flex-row md:flex-wrap md:items-end md:justify-between">
        {children}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 shadow-card">
      <span className="min-w-0 truncate text-sm tabular-nums text-text-muted">{summary}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
        {t('accounting:range.filters')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{t('accounting:range.filters')}</SheetTitle>
            <SheetDescription>{t('accounting:range.filtersBody')}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-4">{children}</SheetBody>
          <SheetFooter>
            <Button type="button" onClick={() => setOpen(false)}>
              {t('accounting:range.apply')}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
