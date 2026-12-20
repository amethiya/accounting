import type { CashFlowResponse, CashFlowRow } from '@books/shared';
import { ChevronDown, ChevronRight, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CashPanel } from './CashPanel.js';
import { stockValuationHref } from '../../../entities/report/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { Popover, PopoverContent, PopoverTrigger, StatusChip, cn } from '../../../shared/ui/index.js';
import { buildRowTree, isNegative, isZero, statementAmount } from '../model/cashFlowModel.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const INDENT = ['pl-3', 'pl-8', 'pl-12'] as const;

export interface CashFlowStatementProps {
  data: CashFlowResponse;
  toggled: ReadonlySet<string>;
  expandAll: boolean;
  onToggle: (groupId: string) => void;
}

type Tone = 'plain' | 'subtotal' | 'total' | 'heading';

/**
 * Cash flow statement, indirect method (T-1728 D3): Operating, Investing and Financing sections in one
 * Particulars | Amount table, then the net change and the opening and closing cash, and the cash panel.
 * Outflows are in brackets, so direction never depends on colour. Money stays a string throughout.
 */
export function CashFlowStatement({ data, toggled, expandAll, onToggle }: CashFlowStatementProps) {
  const { t } = useAppTranslation('reports');
  const range = `?dateFrom=${data.range.dateFrom}&dateTo=${data.range.dateTo}`;
  const valuation = stockValuationHref(data.range.dateTo);

  const wcTree = buildRowTree(data.operating.workingCapital, toggled, expandAll);
  const invTree = buildRowTree(data.investing.rows, toggled, expandAll);
  const finTree = buildRowTree(data.financing.rows, toggled, expandAll);

  const rowLabel = (row: CashFlowRow, operating: boolean) => {
    if (row.labelKey) return t(`statement.${row.labelKey}` as 'statement.row.closingStock', { defaultValue: row.name });
    if (row.kind === 'group' && operating) return t('cashFlow.changeIn', { group: row.name });
    return row.name;
  };

  function ledgerRows(tree: ReturnType<typeof buildRowTree>, operating: boolean): ReactNode[] {
    return tree.visible.map((row) => {
      const isGroup = row.kind === 'group';
      const hasChildren = tree.parents.has(row.id);
      const isOpen = tree.open.has(row.id);
      const label = rowLabel(row, operating);
      let cell: ReactNode;
      if (isGroup && hasChildren) {
        cell = (
          <button
            type="button"
            onClick={() => onToggle(row.id)}
            aria-expanded={isOpen}
            aria-label={t(isOpen ? 'statement.collapse' : 'statement.expand', { name: row.name })}
            className="inline-flex items-center gap-1 font-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isOpen ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
            {label}
          </button>
        );
      } else if (row.ledgerId) {
        cell = (
          <Link to={`/accounting/ledgers/${row.ledgerId}${range}`} className={LINK_CLASS}>
            {label}
          </Link>
        );
      } else if (row.kind === 'stock') {
        cell = (
          <span className="flex flex-wrap items-center gap-2">
            {label}
            <StatusChip tone="info" dot={false}>
              {valuation ? (
                <Link to={valuation} className="underline underline-offset-2">
                  {t('statement.fromStockValuation')}
                </Link>
              ) : (
                t('statement.fromStockValuation')
              )}
            </StatusChip>
          </span>
        );
      } else {
        cell = <span className={cn(isGroup && 'pl-5')}>{label}</span>;
      }
      return (
        <Line key={row.id} id={row.id} tone={isGroup ? 'subtotal' : 'plain'} indent={isGroup || row.kind === 'stock' ? 1 : 2} amount={row.amount}>
          {cell}
        </Line>
      );
    });
  }

  const netProfitLink = `/reports/profit-and-loss${range}`;

  return (
    <div className="flex flex-col gap-6" data-testid="cash-flow-statement">
      <div className={REPORT_WRAP}>
        <table className={cn(REPORT_TABLE, 'min-w-[24rem]')}>
          <caption className="sr-only">{t('items.cash_flow.title')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={cn(REPORT_TH, 'text-left')}>{t('cashFlow.col.particulars')}</th>
              <th scope="col" className={cn(REPORT_TH, 'text-right')}>{t('cashFlow.col.amount')}</th>
            </tr>
          </thead>
          <tbody>
            <Heading label={t('cashFlow.operating.title')} />
            <Line id="net-profit" tone="plain" indent={0} amount={data.operating.netProfit}>
              <Link to={netProfitLink} className={LINK_CLASS}>
                {t('cashFlow.operating.netProfit')}
              </Link>
            </Line>
            {data.operating.adjustments.length > 0 ? (
              <>
                <SubHeading label={t('cashFlow.operating.adjustments')} />
                {data.operating.adjustments.map((row) => (
                  <Line key={row.id} id={row.id} tone="plain" indent={1} amount={row.amount}>
                    {row.ledgerId ? (
                      <Link to={`/accounting/ledgers/${row.ledgerId}${range}`} className={LINK_CLASS}>
                        {row.name}
                      </Link>
                    ) : (
                      row.name
                    )}
                  </Line>
                ))}
              </>
            ) : null}
            <Line id="before-wc" tone="subtotal" indent={0} amount={data.operating.beforeWorkingCapital}>
              {t('cashFlow.operating.beforeWorkingCapital')}
            </Line>
            {data.operating.workingCapital.length > 0 ? (
              <>
                <SubHeading label={t('cashFlow.operating.workingCapital')} />
                {ledgerRows(wcTree, true)}
              </>
            ) : null}
            <Line id="operating-total" tone="total" indent={0} amount={data.operating.total}>
              {t('cashFlow.operating.total')}
            </Line>

            <Heading label={t('cashFlow.investing.title')} />
            {data.investing.rows.length === 0 ? <Empty label={t('cashFlow.noActivity')} /> : ledgerRows(invTree, false)}
            <Line id="investing-total" tone="total" indent={0} amount={data.investing.total}>
              {t('cashFlow.investing.total')}
            </Line>

            <Heading label={t('cashFlow.financing.title')} />
            {data.financing.rows.length === 0 ? <Empty label={t('cashFlow.noActivity')} /> : ledgerRows(finTree, false)}
            <Line id="financing-total" tone="total" indent={0} amount={data.financing.total}>
              {t('cashFlow.financing.total')}
            </Line>
          </tbody>
          <tfoot className={cn(REPORT_TFOOT, '[&_th]:bg-surface-muted')}>
            <tr data-testid="cf-net-change">
              <th scope="row" className="px-3 py-2 text-left">{t(isNegative(data.netChange) ? 'cashFlow.netDecrease' : 'cashFlow.netIncrease')}</th>
              <td className={REPORT_NUM}>{statementAmount(data.netChange)}</td>
            </tr>
            <tr data-testid="cf-opening-cash">
              <th scope="row" className="px-3 py-2 text-left font-medium">{t('cashFlow.openingCash')}</th>
              <td className={REPORT_NUM}>{statementAmount(data.cash.opening)}</td>
            </tr>
            <tr data-testid="cf-closing-cash">
              <th scope="row" className="px-3 py-2 text-left">{t('cashFlow.closingCash')}</th>
              <td className={REPORT_NUM}>{statementAmount(data.cash.closing)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <CashPanel cash={data.cash} ledgerSearch={range} />

      <p className="flex flex-wrap items-center gap-2 text-xs text-text-muted" data-testid="cash-flow-footnote">
        <span>{t('cashFlow.fyNote', { fy: data.range.fyLabel, from: formatDate(data.range.dateFrom), to: formatDate(data.range.dateTo) })}</span>
        <span>{t('cashFlow.classification', { version: data.classificationVersion })}</span>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t('cashFlow.helpLabel')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Info aria-hidden="true" className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="p-3 text-sm">{t('cashFlow.help')}</PopoverContent>
        </Popover>
      </p>
    </div>
  );
}

function Heading({ label }: { label: string }) {
  return (
    <tr className="border-t border-border bg-surface-muted">
      <th scope="colgroup" colSpan={2} className="px-3 py-2 text-left text-sm font-semibold text-text">
        {label}
      </th>
    </tr>
  );
}

function SubHeading({ label }: { label: string }) {
  return (
    <tr className="border-t border-border bg-surface">
      <th scope="colgroup" colSpan={2} className="px-3 py-2 pl-5 text-left text-sm font-medium italic text-text-muted">
        {label}
      </th>
    </tr>
  );
}

function Empty({ label }: { label: string }) {
  return (
    <tr className="border-t border-border bg-surface">
      <td colSpan={2} className="px-3 py-3 pl-5 text-sm text-text-muted">
        {label}
      </td>
    </tr>
  );
}

function Line({ id, tone, indent, amount, children }: { id: string; tone: Tone; indent: 0 | 1 | 2; amount: string; children: ReactNode }) {
  const emphasised = tone === 'subtotal' || tone === 'total';
  return (
    <tr
      data-testid={`cf-row-${id}`}
      className={cn('border-t border-border hover:bg-surface-muted', tone === 'total' ? 'bg-surface-muted font-semibold' : 'bg-surface', tone === 'subtotal' && 'font-medium')}
    >
      <th scope="row" className={cn('px-3 py-2 text-left font-[inherit]', INDENT[indent])}>
        {children}
      </th>
      <td className={cn(REPORT_NUM, emphasised && 'font-semibold', !emphasised && isZero(amount) && 'text-text-subtle')}>{statementAmount(amount)}</td>
    </tr>
  );
}
