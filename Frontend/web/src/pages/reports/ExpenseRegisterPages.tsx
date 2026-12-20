import { EXPENSE_PAYMENT_MODES_VIEW, EXPENSE_REGISTER_GROUPS, EXPENSE_CATEGORY_SORTS } from '@books/shared';
import type { ExpenseCategorySummaryRow, ExpenseRegisterRow } from '@books/shared';
import { useMemo } from 'react';

import {
  DocNumberCell,
  RegisterNote,
  SortControl,
  VoidedToggle,
} from './registerCells.js';
import { RegisterFrame } from './RegisterFrame.js';
import {
  VOIDED_ROW,
  useGroupLabel,
  useRegisterUrl,
  useTaxLabels,
} from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useMasterList } from '../../entities/master/index.js';
import { useExpenseCategorySummary, useExpenseRegister } from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Badge, EmptyState, Label, SegmentedControl } from '../../shared/ui/index.js';
import {
  RegisterChoiceFilter,
  RegisterGroupBy,
  RegisterTable,
  gstSplitColumns,
  layoutRows,
  monthKeyLabel,
} from '../../widgets/register-table/index.js';
import type { RegisterColumn } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

const PAYMENT_TONE = { paid: 'success', payable: 'warning' } as const;
const CATEGORY_PAGE_SIZE = 100;

// ------------------------------------------------------------ expense register

/** `/reports/expense-register` (T-1723 D1): posted expenses with category, tax and payment mode, grouping and totals. */
export function ExpenseRegisterPage() {
  return (
    <ReportGate reportKey="expense_register">
      <ExpenseRegisterBody />
    </ReportGate>
  );
}

function ExpenseRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const categoryId = u.choice('categoryId');
  const paymentMode = u.oneOf('paymentMode', EXPENSE_PAYMENT_MODES_VIEW);
  const includeVoided = u.flag('includeVoided');
  const groupBy = u.oneOf('groupBy', EXPENSE_REGISTER_GROUPS) ?? 'none';
  const params = { ...reg.range, ...(categoryId ? { categoryId } : {}), ...(paymentMode ? { paymentMode } : {}), includeVoided, groupBy };
  const query = useExpenseRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const groupLabel = useGroupLabel(groupBy);
  const taxLabels = useTaxLabels(true);
  const categories = useMasterList('expense-categories', { pageSize: CATEGORY_PAGE_SIZE, sort: 'name:asc' });
  const categoryName = categories.data?.data.find((c) => c.id === categoryId)?.name;

  const columns = useMemo<RegisterColumn<ExpenseRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.expenseNo'),
        render: (row) => (
          <DocNumberCell to={`/expenses/${row.data.id}`} permission="expenses.view" number={row.data.number} voided={row.data.status === 'voided'} />
        ),
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      {
        key: 'vendorName',
        header: t('registers.col.vendor'),
        render: (row) => row.data.vendorName ?? <span className="text-text-muted">{t('registers.none')}</span>,
      },
      { key: 'vendorBillNumber', header: t('registers.col.vendorBillNo'), optional: true },
      {
        key: 'categories',
        header: t('registers.col.categories'),
        render: (row) => (
          <span className="flex flex-wrap items-center gap-1">
            {row.data.categories.join(', ')}
            {row.data.categoryCount > row.data.categories.length ? (
              <Badge variant="neutral">{t('registers.moreCategories', { count: row.data.categoryCount - row.data.categories.length })}</Badge>
            ) : null}
          </span>
        ),
      },
      {
        key: 'paymentMode',
        header: t('registers.col.paymentMode'),
        render: (row) => <Badge variant={PAYMENT_TONE[row.data.paymentMode]}>{t(`registers.paymentMode.${row.data.paymentMode}`)}</Badge>,
      },
      ...gstSplitColumns<ExpenseRegisterRow>(taxLabels),
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t, taxLabels],
  );

  const inline = groupBy === 'month';
  const rows = useMemo(
    () => layoutRows<ExpenseRegisterRow>(query.data?.data ?? [], (r) => r.id, inline ? query.data?.groups : undefined, inline ? (r) => r.date.slice(0, 7) : undefined),
    [query.data, inline],
  );

  const categoryOptions = (categories.data?.data ?? []).map((c) => ({ value: c.id, label: c.name }));

  return (
    <RegisterFrame
      reportKey="expense_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(categoryName ? [{ label: t('registers.summary.category'), value: categoryName }] : []),
        { label: t('registers.summary.paymentMode'), value: paymentMode ? t(`registers.paymentMode.${paymentMode}`) : t('registers.filter.allModes') },
        { label: t('registers.summary.groupBy'), value: t(`registers.group.${groupBy}`) },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      filters={
        <>
          <RegisterChoiceFilter
            label={t('registers.filter.category')}
            value={categoryId}
            allLabel={t('registers.filter.allCategories')}
            options={categoryOptions}
            onChange={(v) => u.setChoice('categoryId', v)}
          />
          <RegisterChoiceFilter
            label={t('registers.filter.paymentMode')}
            value={paymentMode}
            allLabel={t('registers.filter.allModes')}
            options={EXPENSE_PAYMENT_MODES_VIEW.map((m) => ({ value: m, label: t(`registers.paymentMode.${m}`) }))}
            onChange={(v) => u.setChoice('paymentMode', v)}
          />
          <RegisterGroupBy
            value={groupBy}
            options={EXPENSE_REGISTER_GROUPS.map((g) => ({ value: g, label: t(`registers.group.${g}`) }))}
            onChange={(v) => u.setChoice('groupBy', v === 'none' ? null : v)}
          />
          <VoidedToggle checked={includeVoided} onChange={(on) => u.setFlag('includeVoided', on)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('expenseRegister.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <div className="flex flex-col gap-4">
            {groupBy === 'category' ? <CategorySubtotals groups={query.data.groups} /> : null}
            <RegisterTable<ExpenseRegisterRow>
              reportKey="expense_register"
              caption={t('expenseRegister.caption')}
              columns={columns}
              rows={rows}
              totals={query.data.totals}
              totalLabel={t('registers.totalExpenses', { count: query.data.total })}
              groupLabel={groupLabel}
              rowClassName={(row) => (row.kind === 'data' && row.data.status === 'voided' ? VOIDED_ROW : undefined)}
              paging={query.data}
              onPageChange={u.onPageChange}
              onPageSizeChange={u.onPageSizeChange}
              note={<RegisterNote voided={includeVoided} grouped={inline} />}
            />
          </div>
        )
      ) : null}
    </RegisterFrame>
  );
}

type SubtotalRow = Record<string, unknown>;

/**
 * `groupBy=category` (T-1723 D5): an expense can span several categories, so its rows cannot sit under one header.
 * The server's per-category subtotals (each line counted into its own category, whole range) show as a panel above the rows.
 */
function CategorySubtotals({ groups }: { groups: readonly { key: string; label: string; totals: Record<string, unknown> }[] }) {
  const { t } = useAppTranslation('reports');
  const taxLabels = useTaxLabels(true);
  const columns = useMemo<ReportTableColumn<SubtotalRow>[]>(
    () => [
      { key: 'label', header: t('registers.col.category') },
      { key: 'taxable', header: taxLabels.taxable, kind: 'money' },
      { key: 'cgst', header: taxLabels.cgst, kind: 'money' },
      { key: 'sgst', header: taxLabels.sgst, kind: 'money' },
      { key: 'igst', header: taxLabels.igst, kind: 'money' },
      { key: 'itc', header: taxLabels.itc ?? '', kind: 'money' },
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t, taxLabels],
  );
  const rows: ReportTableRow<SubtotalRow>[] = groups.map((g) => ({ id: g.key, kind: 'data', data: { ...g.totals, label: g.label } }));
  if (rows.length === 0) return null;
  return (
    <section aria-label={t('expenseRegister.subtotals.title')} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">{t('expenseRegister.subtotals.title')}</h3>
      <p className="text-sm text-text-muted">{t('expenseRegister.subtotals.body')}</p>
      <ReportTable<SubtotalRow> columns={columns} rows={rows} caption={t('expenseRegister.subtotals.title')} />
    </section>
  );
}

// ------------------------------------------------------ expense category summary

/** `/reports/expense-category-summary` (T-1723 D1): spend per category, optionally with one column per month. */
export function ExpenseCategorySummaryPage() {
  return (
    <ReportGate reportKey="expense_category_summary">
      <ExpenseCategorySummaryBody />
    </ReportGate>
  );
}

type CategoryRow = ExpenseCategorySummaryRow & Record<string, unknown>;

function ExpenseCategorySummaryBody() {
  const { t, i18n } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const sort = u.oneOf('sort', EXPENSE_CATEGORY_SORTS) ?? 'total';
  const monthly = u.choice('columns') === 'monthly';
  const params = { ...reg.range, sort, ...(monthly ? { columns: 'monthly' as const } : {}) };
  const query = useExpenseCategorySummary({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);

  const columns = useMemo<RegisterColumn<CategoryRow>[]>(() => {
    const months = query.data?.months ?? [];
    const base: RegisterColumn<CategoryRow>[] = [
      { key: 'name', header: t('registers.col.category') },
      { key: 'ledgerName', header: t('registers.col.ledger'), optional: true },
      { key: 'expenseCount', header: t('registers.col.expenseCount'), kind: 'count', optional: true },
    ];
    const monthCols: RegisterColumn<CategoryRow>[] = monthly
      ? months.map((m, i) => ({ key: `month:${i}`, header: monthKeyLabel(m, i18n.language), kind: 'money' as const }))
      : [];
    return [
      ...base,
      ...monthCols,
      { key: 'taxable', header: t('registers.col.taxable'), kind: 'money', optional: true },
      { key: 'tax', header: t('registers.col.tax'), kind: 'money', optional: true },
      { key: 'itc', header: t('registers.col.itc'), kind: 'money', optional: true },
      { key: 'total', header: monthly ? t('registers.col.totalAll') : t('registers.col.total'), kind: 'money' },
    ];
  }, [t, monthly, query.data?.months, i18n.language]);

  const flatten = <R extends { monthly?: string[] | undefined }>(row: R): R & Record<string, unknown> => {
    const out: Record<string, unknown> = { ...row };
    row.monthly?.forEach((v, i) => {
      out[`month:${i}`] = v;
    });
    return out as R & Record<string, unknown>;
  };
  const rows = useMemo(
    () => layoutRows<CategoryRow>((query.data?.data ?? []).map(flatten), (r) => r.categoryId, undefined, undefined),
    [query.data],
  );
  const totals = query.data ? flatten(query.data.totals) : undefined;

  return (
    <RegisterFrame
      reportKey="expense_category_summary"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        { label: t('registers.summary.sort'), value: t(`registers.sort.${sort}`) },
        { label: t('export.summary.columns'), value: monthly ? t('export.summary.monthly') : t('export.summary.totalOnly') },
      ]}
      filters={
        <>
          <div className="flex flex-col gap-1">
            <Label>{t('export.summary.columns')}</Label>
            <SegmentedControl
              aria-label={t('export.summary.columns')}
              options={[
                { value: 'total', label: t('export.summary.totalOnly') },
                { value: 'monthly', label: t('export.summary.monthly') },
              ]}
              value={monthly ? 'monthly' : 'total'}
              onValueChange={(v) => u.setChoice('columns', v === 'monthly' ? 'monthly' : null)}
            />
          </div>
          <SortControl value={sort} options={EXPENSE_CATEGORY_SORTS} onChange={(v) => u.setChoice('sort', v === 'total' ? null : v)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('expenseCategorySummary.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<CategoryRow>
            reportKey={monthly ? 'expense_category_summary_monthly' : 'expense_category_summary'}
            caption={t('expenseCategorySummary.caption')}
            columns={columns}
            rows={rows}
            totals={totals}
            totalLabel={t('registers.totalCategories', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={monthly ? t('expenseCategorySummary.noteMonthly') : t('expenseCategorySummary.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}
