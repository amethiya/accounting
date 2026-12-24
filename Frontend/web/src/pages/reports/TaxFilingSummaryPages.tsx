import type { InterestChargesRow, InterestChargesSection, StatementCategoryRow, StatementCategoryTotals } from '@books/shared';
import { useMemo } from 'react';

import { RegisterFrame } from './RegisterFrame.js';
import { useRegisterUrl } from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { useMasterList } from '../../entities/master/index.js';
import { LedgerMultiSelect, useInterestChargesSummary, useStatementCategorySummary } from '../../entities/report/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState, FadeIn, Label } from '../../shared/ui/index.js';
import { DrillLink, RegisterChoiceFilter } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

// ------------------------------------------------- statement category summary

/** `/reports/statement-category-summary` (T-2012 D4): the bank statement by the group each line was assigned to. */
export function StatementCategorySummaryPage() {
  return (
    <ReportGate reportKey="statement_category_summary">
      <StatementCategorySummaryBody />
    </ReportGate>
  );
}

/** Only mounted with `masters.view`, so the bank-account list is never requested without it. */
function BankAccountFilter({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { t } = useAppTranslation('reports');
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 });
  return (
    <RegisterChoiceFilter
      label={t('taxFiling.bankAccount')}
      value={value}
      allLabel={t('taxFiling.allBankAccounts')}
      options={(accounts.data?.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
      onChange={onChange}
    />
  );
}

/** `name` for a total or header line; a group row carries the whole group. */
type StatementLine = Partial<StatementCategoryRow> & Partial<StatementCategoryTotals> & { name: string } & Record<string, unknown>;

function StatementCategorySummaryBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const canPickBank = usePermission('masters.view');
  const bankAccountId = u.choice('bankAccountId');
  const params = { ...reg.range, ...(bankAccountId ? { bankAccountId } : {}) };
  const query = useStatementCategorySummary(params, reg.enabled);
  const data = query.data;
  const { dateFrom, dateTo } = reg.range;

  const columns = useMemo<ReportTableColumn<StatementLine>[]>(
    () => [
      {
        key: 'name',
        header: t('taxFiling.col.group'),
        render: (row) =>
          row.id === 'not-grouped' ? (
            <DrillLink
              to={`/statement/transactions?${new URLSearchParams({ assignment: 'unassigned', dateFrom, dateTo, ...(bankAccountId ? { bankAccountId } : {}) }).toString()}`}
              permission="statement.view"
            >
              {row.data.name}
            </DrillLink>
          ) : (
            row.data.name
          ),
      },
      { key: 'linkedTo', header: t('taxFiling.col.linkedTo'), render: (row) => (row.kind === 'data' && row.data.groupId ? (row.data.linkedTo?.name ?? t('taxFiling.notLinked')) : null) },
      { key: 'transactions', header: t('taxFiling.col.transactions'), kind: 'count' },
      { key: 'posted', header: t('taxFiling.col.posted'), kind: 'count' },
      { key: 'payments', header: t('taxFiling.col.payments'), kind: 'money' },
      { key: 'receipts', header: t('taxFiling.col.receipts'), kind: 'money' },
      { key: 'net', header: t('taxFiling.col.net'), kind: 'signed_money' },
    ],
    [t, dateFrom, dateTo, bankAccountId],
  );

  const rows = useMemo<ReportTableRow<StatementLine>[]>(() => {
    if (!data) return [];
    const out: ReportTableRow<StatementLine>[] = [];
    for (const side of ['purchase', 'sales'] as const) {
      const items = data.data.filter((r) => r.side === side);
      if (items.length === 0) continue;
      out.push({ id: side, kind: 'subtotal', data: { ...data.sides[side], name: t(`taxFiling.side.${side}`) } });
      for (const item of items) out.push({ id: item.groupId, kind: 'data', depth: 1, data: { ...item } });
    }
    if (data.notGrouped.transactions > 0) out.push({ id: 'not-grouped', kind: 'data', data: { ...data.notGrouped, name: t('taxFiling.notGrouped') } });
    out.push({ id: 'total', kind: 'total', data: { ...data.totals, name: t('taxFiling.total') } });
    return out;
  }, [data, t]);

  return (
    <RegisterFrame
      reportKey="statement_category_summary"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('taxFiling.bankAccount'), value: data?.bankAccount?.name ?? t('taxFiling.allBankAccounts') }]}
      filters={canPickBank ? <BankAccountFilter value={bankAccountId} onChange={(v) => u.setChoice('bankAccountId', v)} /> : null}
    >
      {data ? (
        data.totals.transactions === 0 ? (
          <EmptyState title={t('taxFiling.statementEmpty')} description={t('registers.empty.body')} />
        ) : (
          <FadeIn>
            <ReportTable<StatementLine> columns={columns} rows={rows} caption={t('items.statement_category_summary.title')} />
          </FadeIn>
        )
      ) : null}
    </RegisterFrame>
  );
}

// ------------------------------------------------- interest and charges summary

/** `/reports/interest-charges-summary` (T-2012 D4): interest and bank charges paid, and interest received. */
export function InterestChargesSummaryPage() {
  return (
    <ReportGate reportKey="interest_charges_summary">
      <InterestChargesSummaryBody />
    </ReportGate>
  );
}

type InterestLine = Partial<InterestChargesRow> & { name: string } & Record<string, unknown>;

function InterestSection({ title, totalLabel, section, dateFrom, dateTo }: { title: string; totalLabel: string; section: InterestChargesSection; dateFrom: string; dateTo: string }) {
  const { t } = useAppTranslation('reports');
  const columns = useMemo<ReportTableColumn<InterestLine>[]>(
    () => [
      {
        key: 'name',
        header: t('taxFiling.col.ledger'),
        render: (row) =>
          row.data.ledgerId ? (
            <DrillLink to={`/accounting/ledgers/${row.data.ledgerId}?dateFrom=${dateFrom}&dateTo=${dateTo}`} permission="reports.view" allOf={['accounting.view']}>
              {row.data.name}
            </DrillLink>
          ) : (
            row.data.name
          ),
      },
      { key: 'groupName', header: t('taxFiling.col.ledgerGroup') },
      { key: 'debit', header: t('taxFiling.col.debit'), kind: 'money' },
      { key: 'credit', header: t('taxFiling.col.credit'), kind: 'money' },
      { key: 'net', header: t('taxFiling.col.net'), kind: 'signed_money' },
    ],
    [t, dateFrom, dateTo],
  );
  const rows: ReportTableRow<InterestLine>[] = [
    ...section.rows.map((r) => ({ id: r.ledgerId, kind: 'data' as const, data: { ...r } })),
    { id: 'total', kind: 'total', data: { name: totalLabel, debit: section.debit, credit: section.credit, net: section.net } },
  ];
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">{title}</h3>
      {section.rows.length === 0 ? (
        <p className="text-sm text-text-muted">{t('taxFiling.noLedgers')}</p>
      ) : (
        <ReportTable<InterestLine> columns={columns} rows={rows} caption={title} />
      )}
    </section>
  );
}

function InterestChargesSummaryBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const ledgerIds = u.choice('ledgerIds');
  const params = { ...reg.range, ...(ledgerIds ? { ledgerIds } : {}) };
  const query = useInterestChargesSummary(params, reg.enabled);
  const data = query.data;
  const selected = ledgerIds ? ledgerIds.split(',') : (data?.ledgers ?? []).filter((l) => l.selected).map((l) => l.id);

  return (
    <RegisterFrame
      reportKey="interest_charges_summary"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('taxFiling.ledgers'), value: data?.selectedByName === false ? t('taxFiling.ledgersChosen', { count: selected.length }) : t('taxFiling.ledgersSuggested') }]}
      filters={
        data ? (
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <Label htmlFor="interest-ledgers">{t('taxFiling.ledgers')}</Label>
              {ledgerIds ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => u.setChoice('ledgerIds', null)}>
                  {t('ledgerSelect.reset')}
                </Button>
              ) : null}
            </div>
            <LedgerMultiSelect
              id="interest-ledgers"
              label={t('taxFiling.ledgers')}
              ledgers={data.ledgers}
              selected={selected}
              onChange={(ids) => u.setChoice('ledgerIds', ids.join(','))}
            />
          </div>
        ) : null
      }
    >
      {data ? (
        <FadeIn className="flex flex-col gap-5">
          <p className="text-sm text-text-muted">{data.selectedByName ? t('taxFiling.byName') : t('taxFiling.byChoice')}</p>
          <InterestSection title={t('taxFiling.paid')} totalLabel={t('taxFiling.paidTotal')} section={data.paid} dateFrom={reg.range.dateFrom} dateTo={reg.range.dateTo} />
          <InterestSection title={t('taxFiling.received')} totalLabel={t('taxFiling.receivedTotal')} section={data.received} dateFrom={reg.range.dateFrom} dateTo={reg.range.dateTo} />
        </FadeIn>
      ) : null}
    </RegisterFrame>
  );
}
