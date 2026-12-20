import { Columns3 } from 'lucide-react';
import { useMemo } from 'react';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FadeIn,
  Pagination,
} from '../../../shared/ui/index.js';
import { ReportTable, formatReportCell } from '../../report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../report-viewer/index.js';
import { useHiddenColumns } from '../model/columnPrefs.js';

export interface RegisterColumn<T> extends ReportTableColumn<T> {
  /** The user may hide this column with the column chooser (T-1723 D2). The first column never is. */
  optional?: boolean;
}

export interface RegisterTablePage {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RegisterTableProps<T extends Record<string, unknown>> {
  /** Remembers the hidden columns per report (`localStorage`, never required). */
  reportKey: string;
  caption: string;
  columns: readonly RegisterColumn<T>[];
  rows: readonly ReportTableRow<T>[];
  /** The response `totals`, rendered as the closing row. Never summed in the browser. */
  totals: Record<string, unknown> | undefined;
  /** First-column content of the closing row, e.g. "Total (12 invoices)". */
  totalLabel: ReactNode;
  /** First-column content of a group header row (group rows come from `layoutRows`). */
  groupLabel?: (label: string) => ReactNode;
  rowClassName?: (row: ReportTableRow<T>) => string | undefined;
  paging: RegisterTablePage;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  /** Shown above the table beside the column chooser (a one-line hint such as "Voided documents are left out of the totals"). */
  note?: ReactNode;
}

/**
 * The shared register table (T-1723 D2): the report table with a "Columns" chooser for the optional columns, group
 * header rows, a closing totals row straight from the server and server paging. Money is formatted from decimal strings.
 */
export function RegisterTable<T extends Record<string, unknown>>({
  reportKey,
  caption,
  columns,
  rows,
  totals,
  totalLabel,
  groupLabel,
  rowClassName,
  paging,
  onPageChange,
  onPageSizeChange,
  note,
}: RegisterTableProps<T>) {
  const { t } = useAppTranslation('reports');
  const { hidden, setHidden } = useHiddenColumns(reportKey);
  const optional = columns.filter((c) => c.optional);

  const visible = useMemo(() => {
    const shown = columns.filter((c) => !(c.optional && hidden.includes(c.key)));
    return shown.map((col, index): RegisterColumn<T> => {
      const custom = col.render;
      return {
        ...col,
        render: (row) => {
          if (index === 0 && row.kind === 'total') return <span>{totalLabel}</span>;
          if (index === 0 && row.kind === 'group') return <span className="font-semibold">{groupLabel ? groupLabel(String((row.data as Record<string, unknown>)['__groupLabel'] ?? '')) : null}</span>;
          // Group and closing rows hold amounts only; a custom cell (links, chips) is for document rows.
          if (row.kind !== 'data' || !custom) return formatReportCell(col.kind ?? 'text', row.data[col.key]);
          return custom(row);
        },
      };
    });
  }, [columns, hidden, totalLabel, groupLabel]);

  const tableRows = useMemo<ReportTableRow<T>[]>(
    () => (totals ? [...rows, { id: 'register-total', kind: 'total', data: totals as T }] : [...rows]),
    [rows, totals],
  );

  return (
    <FadeIn className="flex flex-col gap-3" data-testid="register-table">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm text-text-muted">{note}</p>
        {optional.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Columns3 aria-hidden="true" className="h-4 w-4" />
                {t('registers.columns.button')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {optional.map((col) => (
                <DropdownMenuCheckboxItem
                  key={col.key}
                  checked={!hidden.includes(col.key)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(checked) => setHidden(checked ? hidden.filter((k) => k !== col.key) : [...hidden, col.key])}
                >
                  {col.header}
                </DropdownMenuCheckboxItem>
              ))}
              {hidden.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setHidden([])}>{t('registers.columns.reset')}</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <ReportTable<T>
        columns={visible}
        rows={tableRows}
        caption={caption}
        {...(rowClassName ? { rowClassName } : {})}
      />
      <Pagination
        page={paging.page}
        pageSize={paging.pageSize}
        total={paging.total}
        totalPages={paging.totalPages}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </FadeIn>
  );
}
