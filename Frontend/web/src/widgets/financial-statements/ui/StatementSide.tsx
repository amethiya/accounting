import type { FinancialStatementRow } from '@books/shared';
import { ChevronDown, ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';

import { stockValuationHref } from '../../../entities/report/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_WRAP, REPORT_TFOOT, REPORT_TH, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { Popover, PopoverContent, PopoverTrigger, StatusChip, cn } from '../../../shared/ui/index.js';
import { buildStatementTree, isZeroMoney } from '../model/statementModel.js';

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const EMPHASISED_ROW = 'bg-surface-muted font-semibold';
const PLAIN_ROW = 'bg-surface';
const INDENT = ['pl-3', 'pl-7', 'pl-11', 'pl-14', 'pl-16', 'pl-20'] as const;

export interface StatementSideProps {
  title: string;
  rows: readonly FinancialStatementRow[];
  /** One header per amount column (a month, "Total", an as-on date or "Amount"). */
  headers: readonly string[];
  total: readonly string[];
  totalLabel: string;
  toggled: ReadonlySet<string>;
  expandAll: boolean;
  onToggle: (groupId: string) => void;
  /** Search string appended to a ledger's statement link, e.g. `?dateFrom=..&dateTo=..`. */
  ledgerSearch: string;
  /** The date a stock row's valuation link asks for. */
  stockAsOf: string;
  /** Shown as a help popover on the computed row with this id (the balance sheet's opening difference). */
  helpFor?: { rowId: string; text: string } | undefined;
}

function amountText(amount: string | undefined): string {
  return isZeroMoney(amount) ? '—' : formatMoney(amount as string);
}

/**
 * One side (Debit or Credit, Liabilities or Assets) of a financial statement as a table with one amount
 * column per period. Group rows open and close, ledger rows lead to their statement for the same range,
 * stock rows say where their figure comes from, computed rows are labelled as computed.
 */
export function StatementSide({ title, rows, headers, total, totalLabel, toggled, expandAll, onToggle, ledgerSearch, stockAsOf, helpFor }: StatementSideProps) {
  const { t } = useAppTranslation('reports');
  const tree = buildStatementTree(rows, toggled, expandAll);
  const valuation = stockValuationHref(stockAsOf);
  const label = (row: FinancialStatementRow) =>
    row.labelKey ? t(`statement.${row.labelKey}` as 'statement.row.closingStock', { defaultValue: row.name }) : row.name;

  return (
    <div className={REPORT_WRAP}>
      <table className={cn(REPORT_TABLE, 'table-fixed')} style={{ minWidth: `${12 + 7 * headers.length}rem` }}>
        <caption className="sr-only">{title}</caption>
        <colgroup>
          <col className="w-auto" />
          {headers.map((h) => (
            <col key={h} style={{ width: '7rem' }} />
          ))}
        </colgroup>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={cn(REPORT_TH, 'sticky left-0 z-[3] bg-surface-muted text-left')}>
              {title}
            </th>
            {headers.map((h) => (
              <th key={h} scope="col" className={cn(REPORT_TH, 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tree.visible.length === 0 ? (
            <tr>
              <td colSpan={headers.length + 1} className="px-3 py-4 text-center text-text-muted">
                {t('statement.noRows')}
              </td>
            </tr>
          ) : null}
          {tree.visible.map((row) => {
            const isGroup = row.kind === 'group';
            const hasChildren = tree.parents.has(row.id);
            const isOpen = tree.open.has(row.id);
            const emphasised = isGroup && row.depth === 0;
            const computed = row.kind === 'stock' || row.kind === 'synthetic';
            const rowBg = emphasised ? EMPHASISED_ROW : PLAIN_ROW;
            return (
              <tr key={row.id} className={cn('border-t border-border hover:bg-surface-muted', rowBg, isGroup && !emphasised && 'font-medium', computed && 'italic')}>
                <th scope="row" className={cn('sticky left-0 z-[1] bg-inherit px-3 py-2 text-left font-[inherit]', INDENT[Math.min(row.depth, 5)])}>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {isGroup && hasChildren ? (
                      <button
                        type="button"
                        onClick={() => onToggle(row.id)}
                        aria-expanded={isOpen}
                        aria-label={t(isOpen ? 'statement.collapse' : 'statement.expand', { name: row.name })}
                        className="inline-flex items-center gap-1 font-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isOpen ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
                        {label(row)}
                      </button>
                    ) : row.kind === 'ledger' && row.ledgerId ? (
                      <Link to={`/accounting/ledgers/${row.ledgerId}${ledgerSearch}`} className={LINK_CLASS}>
                        {label(row)}
                      </Link>
                    ) : (
                      <span className={cn(isGroup && 'pl-5')}>{label(row)}</span>
                    )}
                    {row.kind === 'stock' ? (
                      <StatusChip tone="info" dot={false}>
                        {valuation ? (
                          <Link to={valuation} className="underline underline-offset-2">
                            {t('statement.fromStockValuation')}
                          </Link>
                        ) : (
                          t('statement.fromStockValuation')
                        )}
                      </StatusChip>
                    ) : null}
                    {row.kind === 'synthetic' && row.parentId === null && row.id !== 'pnl-account' ? (
                      <StatusChip tone="info" dot={false}>
                        {t('statement.computed')}
                      </StatusChip>
                    ) : null}
                    {helpFor && helpFor.rowId === row.id ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label={t('statement.explain', { name: label(row) })}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Info aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="p-3 text-sm not-italic">{helpFor.text}</PopoverContent>
                      </Popover>
                    ) : null}
                  </span>
                </th>
                {headers.map((h, i) => (
                  <td key={h} className={cn(REPORT_NUM, isZeroMoney(row.amounts[i]) && 'text-text-subtle')}>
                    {amountText(row.amounts[i])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
        <tfoot className={cn(REPORT_TFOOT, '[&_th]:bg-surface-muted')}>
          <tr>
            <th scope="row" className="sticky left-0 z-[1] px-3 py-2 text-left">
              {totalLabel}
            </th>
            {headers.map((h, i) => (
              <td key={h} className={REPORT_NUM}>
                {formatMoney(total[i] ?? '0.00')}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
