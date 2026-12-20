import { Info } from 'lucide-react';

import { formatMoney } from '../../../shared/lib/money.js';
import { SectionCard, Tooltip, cn } from '../../../shared/ui/index.js';

export interface AmountRow {
  key: string;
  label: string;
  /** The plain meaning, shown as a tooltip (and as small text in the stacked layout). */
  hint?: string | undefined;
  /** One value per column; `null` is a cell the portal form does not have ("-"). */
  cells: ReadonlyArray<string | null>;
  emphasis?: boolean | undefined;
  /** A sub-heading row with no amounts ("4(A) ITC available"). */
  heading?: boolean | undefined;
}

export interface AmountTableProps {
  title: string;
  description?: string | undefined;
  columns: readonly string[];
  rows: readonly AmountRow[];
  /** Shown under the table. */
  footnote?: string | undefined;
  /** Hidden from the visual layout but read by screen readers. */
  caption: string;
}

const cell = (value: string | null): string => (value === null ? '–' : formatMoney(value));

/**
 * One portal table as a card (T-1914 D2/D10): a real table from 768 px up, and head-wise stacked cards below it so nothing scrolls
 * sideways at 360 px. Every row can carry a plain-language meaning. Amounts are decimal strings formatted without a number.
 */
export function AmountTable({ title, description, columns, rows, footnote, caption }: AmountTableProps) {
  return (
    <SectionCard title={title} {...(description ? { description } : {})} bodyClassName="p-0">
      <div className="hidden md:block">
        <table className="w-full table-fixed text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-muted text-xs text-text-muted">
            <tr>
              <th scope="col" className="w-[34%] px-4 py-2 text-left font-medium">
                <span className="sr-only">{title}</span>
              </th>
              {columns.map((c) => (
                <th key={c} scope="col" className="px-3 py-2 text-right font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) =>
              row.heading ? (
                <tr key={row.key} className="bg-surface-muted">
                  <th scope="colgroup" colSpan={columns.length + 1} className="px-4 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {row.label}
                  </th>
                </tr>
              ) : (
              <tr key={row.key} className={cn(row.emphasis && 'bg-surface-muted font-semibold')}>
                <th scope="row" className="px-4 py-2 text-left font-normal text-text">
                  <span className="flex items-start gap-1.5">
                    <span className={cn(row.emphasis && 'font-semibold')}>{row.label}</span>
                    {row.hint ? (
                      <Tooltip content={row.hint}>
                        <button
                          type="button"
                          aria-label={row.hint}
                          className="mt-0.5 shrink-0 rounded text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Info aria-hidden="true" className="size-3.5" />
                        </button>
                      </Tooltip>
                    ) : null}
                  </span>
                </th>
                {row.cells.map((value, i) => (
                  <td key={columns[i] ?? i} className={cn('px-3 py-2 text-right tabular-nums', value === null && 'text-text-muted')}>
                    {cell(value)}
                  </td>
                ))}
              </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border md:hidden">
        {rows.map((row) =>
          row.heading ? (
            <li key={row.key} className="bg-surface-muted px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
              {row.label}
            </li>
          ) : (
          <li key={row.key} className={cn('flex flex-col gap-2 px-3 py-3', row.emphasis && 'bg-surface-muted')}>
            <div className="flex flex-col gap-0.5">
              <span className={cn('text-sm text-text', row.emphasis && 'font-semibold')}>{row.label}</span>
              {row.hint ? <span className="text-xs text-text-muted">{row.hint}</span> : null}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {row.cells.map((value, i) =>
                value === null ? null : (
                  <div key={columns[i] ?? i} className="flex items-baseline justify-between gap-2 text-sm">
                    <dt className="text-xs text-text-muted">{columns[i]}</dt>
                    <dd className="tabular-nums text-text">{formatMoney(value)}</dd>
                  </div>
                ),
              )}
            </dl>
          </li>
          ),
        )}
      </ul>
      {footnote ? <p className="border-t border-border px-4 py-2 text-xs text-text-muted">{footnote}</p> : null}
    </SectionCard>
  );
}
