import type { TrialBalanceResponse } from '@books/shared';
import { Check, ChevronDown, ChevronRight, Info } from 'lucide-react';
import { useMemo } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';

import { stockValuationHref } from '../../../entities/report/index.js';
import { useTrialBalance } from '../../../entities/voucher/index.js';
import { useAccountingTranslation, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { ReportScroll } from '../../../shared/lib/ReportScroll.js';
import { REPORT_BALANCE_ROW, REPORT_NUM, REPORT_TABLE, REPORT_TFOOT, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import {
  Alert,
  Button,
  EmptyState,
  FadeIn,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ReportErrorState,
  Skeleton,
  StatusChip,
} from '../../../shared/ui/index.js';

type Row = TrialBalanceResponse['rows'][number];
type Balance = Row['opening'];

export interface TrialBalanceProps {
  dateFrom: string;
  dateTo: string;
  view: 'group' | 'ledger';
  showZero: boolean;
  /** Group ids whose open/closed state differs from the default (top level open, the rest closed). */
  toggled: ReadonlySet<string>;
  onToggle: (groupId: string) => void;
  /** Ledger view: only the ledgers under this group (and its sub-groups). */
  groupFilter: string | null;
  /** A group with no sub-groups was chosen: show its ledgers. */
  onDrillGroup: (groupId: string) => void;
}

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function balanceText(balance: Balance): string {
  return formatDrCr(balance.amount, balance.side);
}

function amountCell(amount: string): string {
  return isPositiveMoney(amount) ? formatMoney(amount) : '—';
}

/**
 * The trial balance (T-0806 D3). Group view is a tree: top-level groups are open one level,
 * each group with sub-groups opens and closes (click, or the Left and Right arrow keys on the
 * row); a group with no sub-groups leads to its ledgers. Ledger view is flat with the group as
 * a column, and each ledger leads to its statement for the same range. The two computed rows
 * (opening difference, earlier years' profit and loss) are labelled as computed and explained.
 * The footer says whether it balances; if it ever does not, that is shown as a fault.
 */
export function TrialBalance({ dateFrom, dateTo, view, showZero, toggled, onToggle, groupFilter, onDrillGroup }: TrialBalanceProps) {
  const { t } = useAccountingTranslation();
  const { t: tr } = useAppTranslation('reports');
  const query = useTrialBalance({ dateFrom, dateTo, view, showZero });

  const data = query.data;
  const model = useMemo(() => (data ? buildModel(data.rows, view, toggled, groupFilter) : null), [data, view, toggled, groupFilter]);

  if (query.error) {
    return <ReportErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:trialBalance.what')} />;
  }
  if (query.isLoading || !data || !model) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const { synthetic, totals, balanced } = data;
  const empty = model.visible.length === 0 && model.stockRows.length === 0 && !synthetic.openingDifference && !synthetic.profitLossPriorYears;
  if (empty) {
    return <EmptyState title={t('accounting:trialBalance.empty.title')} description={t('accounting:trialBalance.empty.body')} />;
  }

  const closingStockLine = data.stock ? tr('trialBalance.closingStockLine', { date: formatDate(dateTo), amount: formatMoney(data.stock.closing) }) : '';
  const ledgerView = view === 'ledger';
  const rangeSearch = `?dateFrom=${dateFrom}&dateTo=${dateTo}`;
  const columns = ledgerView ? 6 : 5;

  return (
    <FadeIn className="flex flex-col gap-3">
      {!balanced ? (
        <Alert tone="danger" title={t('accounting:trialBalance.unbalanced.title')} description={t('accounting:trialBalance.unbalanced.body')} />
      ) : null}
      {data.meta?.warnings.map((w) => (
        <Alert key={w.code} tone="warning" title={tr(`warnings.${w.code}` as 'warnings.REPORTS_ROWS_TRUNCATED', { defaultValue: w.code, ...(w.params ?? {}) })} />
      ))}
      <ReportScroll>
        <table role={ledgerView ? 'table' : 'treegrid'} className={`${REPORT_TABLE} min-w-[46rem]`}>
          <caption className="sr-only">{t('accounting:trialBalance.caption', { from: formatDate(dateFrom), to: formatDate(dateTo) })}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH_STICKY} min-w-52 text-left`}>
                {ledgerView ? t('accounting:trialBalance.col.ledger') : t('accounting:trialBalance.col.particulars')}
              </th>
              {ledgerView ? (
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:trialBalance.col.group')}
                </th>
              ) : null}
              <th scope="col" className={`${REPORT_TH} w-40 text-right`}>
                {t('accounting:trialBalance.col.opening')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-32 text-right`}>
                {t('accounting:trialBalance.col.debit')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-32 text-right`}>
                {t('accounting:trialBalance.col.credit')}
              </th>
              <th scope="col" className={`${REPORT_TH} w-40 text-right`}>
                {t('accounting:trialBalance.col.closing')}
              </th>
            </tr>
          </thead>
          <tbody>
            {model.visible.flatMap((row) => [row, ...(!ledgerView && !model.collapsed.has(row.id) ? (model.stockByParent.get(row.id) ?? []) : [])]).map((row) => {
              if (row.kind === 'stock') {
                return <StockRow key={row.id} row={row} ledgerView={false} dateTo={dateTo} indentRem={0.75 + row.depth * 1.25} />;
              }
              const isLedger = row.kind === 'ledger';
              const hasChildren = model.parents.has(row.id);
              const open = !model.collapsed.has(row.id);
              return (
                <tr
                  key={row.id}
                  role="row"
                  aria-level={ledgerView ? undefined : row.depth + 1}
                  aria-expanded={!ledgerView && hasChildren ? open : undefined}
                  tabIndex={!ledgerView && !isLedger ? 0 : undefined}
                  onKeyDown={(event) => handleRowKey(event, row, { hasChildren, open, onToggle, onDrillGroup, ledgerView })}
                  className={`animate-in border-t border-border duration-fast fade-in hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                    isLedger ? '' : row.depth === 0 ? 'bg-surface-muted font-semibold' : 'font-semibold'
                  }`}
                >
                  <th
                    scope="row"
                    className={`sticky left-0 z-[1] px-3 py-2 text-left ${isLedger ? 'bg-surface font-normal' : row.depth === 0 ? 'bg-surface-muted' : 'bg-surface'}`}
                    style={{ paddingLeft: ledgerView ? undefined : `${0.75 + row.depth * 1.25}rem` }}
                  >
                    {isLedger ? (
                      <Link to={`/accounting/ledgers/${row.id}${rangeSearch}`} className={LINK_CLASS}>
                        {row.name}
                      </Link>
                    ) : hasChildren ? (
                      <button
                        type="button"
                        onClick={() => onToggle(row.id)}
                        aria-label={open ? t('accounting:trialBalance.collapse', { name: row.name }) : t('accounting:trialBalance.expand', { name: row.name })}
                        className="inline-flex items-center gap-1 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {open ? <ChevronDown aria-hidden="true" className="h-4 w-4" /> : <ChevronRight aria-hidden="true" className="h-4 w-4" />}
                        {row.name}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDrillGroup(row.id)}
                        aria-label={t('accounting:trialBalance.showLedgers', { name: row.name })}
                        className="ml-5 font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {row.name}
                      </button>
                    )}
                  </th>
                  {ledgerView ? <td className="px-3 py-2 text-text-muted">{model.groupNames.get(row.parentId ?? '') ?? ''}</td> : null}
                  <td className={REPORT_NUM}>{balanceText(row.opening)}</td>
                  <td className={REPORT_NUM}>{amountCell(row.debit)}</td>
                  <td className={REPORT_NUM}>{amountCell(row.credit)}</td>
                  <td className={REPORT_NUM}>{balanceText(row.closing)}</td>
                </tr>
              );
            })}
            {ledgerView
              ? model.stockRows.map((row) => <StockRow key={row.id} row={row} ledgerView dateTo={dateTo} />)
              : null}
            {synthetic.openingDifference ? (
              <SyntheticRow
                testId="tb-opening-difference"
                label={t('accounting:trialBalance.synthetic.openingDifference.label')}
                explanation={t('accounting:trialBalance.synthetic.openingDifference.explain')}
                balance={synthetic.openingDifference}
                ledgerView={ledgerView}
              />
            ) : null}
            {synthetic.profitLossPriorYears ? (
              <SyntheticRow
                testId="tb-prior-years"
                label={t('accounting:trialBalance.synthetic.priorYears.label')}
                explanation={t('accounting:trialBalance.synthetic.priorYears.explain')}
                balance={synthetic.profitLossPriorYears}
                ledgerView={ledgerView}
              />
            ) : null}
          </tbody>
          <tfoot className={REPORT_TFOOT}>
            <tr>
              <th scope="row" colSpan={ledgerView ? 2 : 1} className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left">
                {t('accounting:trialBalance.totals')}
              </th>
              <td className={REPORT_NUM}>
                <TwoSided dr={totals.openingDr} cr={totals.openingCr} testId="tb-total-opening" />
              </td>
              <td className={REPORT_NUM} data-testid="tb-total-debit">
                {formatMoney(totals.debit)}
              </td>
              <td className={REPORT_NUM} data-testid="tb-total-credit">
                {formatMoney(totals.credit)}
              </td>
              <td className={REPORT_NUM}>
                <TwoSided dr={totals.closingDr} cr={totals.closingCr} testId="tb-total-closing" />
              </td>
            </tr>
            <tr>
              <td colSpan={columns} className="px-3 py-2 font-normal">
                {balanced ? (
                  <StatusChip tone="success" dot={false} data-testid="tb-balanced">
                    <Check aria-hidden="true" className="h-3.5 w-3.5" />
                    {t('accounting:trialBalance.balanced')}
                  </StatusChip>
                ) : (
                  <StatusChip tone="danger" data-testid="tb-unbalanced">
                    {t('accounting:trialBalance.notBalanced')}
                  </StatusChip>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </ReportScroll>
      {data.stock && (isPositiveMoney(data.stock.closing) || isPositiveMoney(data.stock.opening)) ? (
        <p className="text-sm text-text-muted" data-testid="tb-closing-stock">
          {closingStockLine}
        </p>
      ) : null}
    </FadeIn>
  );
}

function TwoSided({ dr, cr, testId }: { dr: string; cr: string; testId: string }) {
  const debitText = formatDrCr(dr, 'dr');
  const creditText = formatDrCr(cr, 'cr');
  return (
    <span className="flex flex-col items-end" data-testid={testId}>
      <span>{debitText}</span>
      <span>{creditText}</span>
    </span>
  );
}

/** The computed opening-stock line (T-1704 D6): from the stock valuation, never posted. */
function StockRow({ row, ledgerView, dateTo, indentRem }: { row: Row; ledgerView: boolean; dateTo: string; indentRem?: number }) {
  const { t } = useAppTranslation('reports');
  const valuation = stockValuationHref(dateTo);
  return (
    <tr className={`${REPORT_BALANCE_ROW} italic`} data-testid="tb-stock-row">
      <th
        scope="row"
        className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left font-normal"
        style={indentRem === undefined ? undefined : { paddingLeft: `${indentRem}rem` }}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span>{t('trialBalance.stockLabel')}</span>
          <StatusChip tone="info" dot={false}>
            {valuation ? (
              <Link to={valuation} className="underline underline-offset-2">
                {t('trialBalance.stockHint')}
              </Link>
            ) : (
              t('trialBalance.stockHint')
            )}
          </StatusChip>
        </span>
      </th>
      {ledgerView ? <td /> : null}
      <td className={REPORT_NUM}>{balanceText(row.opening)}</td>
      <td className={REPORT_NUM}>{amountCell(row.debit)}</td>
      <td className={REPORT_NUM}>{amountCell(row.credit)}</td>
      <td className={REPORT_NUM}>{balanceText(row.closing)}</td>
    </tr>
  );
}

function SyntheticRow({
  label,
  explanation,
  balance,
  ledgerView,
  testId,
}: {
  label: string;
  explanation: string;
  balance: Balance;
  ledgerView: boolean;
  testId: string;
}) {
  const { t } = useAccountingTranslation();
  return (
    <tr className={`${REPORT_BALANCE_ROW} italic`} data-testid={testId}>
      <th scope="row" className="sticky left-0 z-[1] bg-surface-muted px-3 py-2 text-left font-normal">
        <span className="flex flex-wrap items-center gap-2">
          <span>{label}</span>
          <StatusChip tone="info" dot={false}>{t('accounting:trialBalance.synthetic.computed')}</StatusChip>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={t('accounting:trialBalance.synthetic.explainLabel', { name: label })}>
                <Info aria-hidden="true" className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="p-3 text-sm not-italic">{explanation}</PopoverContent>
          </Popover>
        </span>
      </th>
      {ledgerView ? <td /> : null}
      <td className={REPORT_NUM}>{balanceText(balance)}</td>
      <td className="px-3 py-2 text-right text-text-subtle">—</td>
      <td className="px-3 py-2 text-right text-text-subtle">—</td>
      <td className={REPORT_NUM}>{balanceText(balance)}</td>
    </tr>
  );
}

interface Handlers {
  hasChildren: boolean;
  open: boolean;
  ledgerView: boolean;
  onToggle: (id: string) => void;
  onDrillGroup: (id: string) => void;
}

/** Right opens a closed group, Left closes an open one, Enter does what a click does. Only on group rows of the tree. */
function handleRowKey(event: KeyboardEvent<HTMLElement>, row: Row, h: Handlers): void {
  if (h.ledgerView || row.kind !== 'group' || event.target !== event.currentTarget) return;
  if (event.key === 'ArrowRight' && h.hasChildren && !h.open) {
    event.preventDefault();
    h.onToggle(row.id);
  } else if (event.key === 'ArrowLeft' && h.hasChildren && h.open) {
    event.preventDefault();
    h.onToggle(row.id);
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (h.hasChildren) h.onToggle(row.id);
    else h.onDrillGroup(row.id);
  }
}

interface Model {
  visible: Row[];
  /** Ids of groups that have at least one sub-group (group view). */
  parents: Set<string>;
  collapsed: Set<string>;
  groupNames: Map<string, string>;
  /** Computed stock rows to show (all in group view; filtered by group in ledger view). */
  stockRows: Row[];
  /** Group view: stock rows keyed by their parent group, drawn as its children. */
  stockByParent: Map<string, Row[]>;
}

/** Which rows to draw: the tree with its open/closed groups, or the flat ledger list (optionally under one group). */
function buildModel(rows: Row[], view: 'group' | 'ledger', toggled: ReadonlySet<string>, groupFilter: string | null): Model {
  const groups = rows.filter((r) => r.kind === 'group');
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const parents = new Set<string>();
  for (const g of groups) if (g.parentId) parents.add(g.parentId);
  const allStock = rows.filter((r) => r.kind === 'stock');

  if (view === 'ledger') {
    const parentOf = new Map(groups.map((g) => [g.id, g.parentId]));
    const under = (groupId: string | null): boolean => {
      for (let id = groupId; id; id = parentOf.get(id) ?? null) if (id === groupFilter) return true;
      return false;
    };
    const visible = rows.filter((r) => r.kind === 'ledger' && (groupFilter === null || under(r.parentId)));
    const stockRows = allStock.filter((r) => groupFilter === null || under(r.parentId));
    return { visible, parents, collapsed: new Set(), groupNames, stockRows, stockByParent: new Map() };
  }

  // Default: top-level groups open (so their sub-groups show), deeper groups closed; `toggled` flips a group.
  const collapsed = new Set<string>();
  for (const g of groups) {
    const defaultOpen = g.depth === 0;
    const open = toggled.has(g.id) ? !defaultOpen : defaultOpen;
    if (!open) collapsed.add(g.id);
  }
  const stockByParent = new Map<string, Row[]>();
  for (const r of allStock) {
    if (!r.parentId || !groupNames.has(r.parentId)) continue;
    parents.add(r.parentId);
    stockByParent.set(r.parentId, [...(stockByParent.get(r.parentId) ?? []), r]);
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  const visible = groups.filter((g) => {
    for (let p = g.parentId; p; p = byId.get(p)?.parentId ?? null) if (collapsed.has(p)) return false;
    return true;
  });
  return { visible, parents, collapsed, groupNames, stockRows: allStock, stockByParent };
}
