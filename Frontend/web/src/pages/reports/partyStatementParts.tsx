import type { OutstandingBillRow, PartyStatementOpenItems, PartyStatementResponse, PartyStatementRow } from '@books/shared';

import { BucketChip, DOC_LINK } from './outstandingParts.js';
import { VoucherNumber, VoucherTypeBadge } from '../../entities/voucher/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Badge, cn } from '../../shared/ui/index.js';
import type { TablePaginationConfig } from '../../shared/ui/index.js';
import { DrillLink } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

type Party = PartyStatementResponse['party'];

/** Where a statement row's owning document opens; any other type shows as plain text (fail closed, no guessed route). */
const DOCUMENT_LINK: Record<string, { base: string; permission: string }> = {
  sales_invoice: DOC_LINK.sales_invoice,
  purchase_bill: DOC_LINK.purchase_bill,
  expense: DOC_LINK.expense,
};

const hasValue = (amount: string) => /[1-9]/.test(amount);

/** The party block (D2): name, GSTIN, address and type. */
export function PartyBlock({ party }: { party: Party }) {
  const { t } = useAppTranslation('reports');
  return (
    <section aria-label={t('partyStatement.party.label')} className="rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold text-text">{party.name}</h3>
        <Badge variant="info">{t(`partyStatement.type.${party.partyType}`)}</Badge>
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-text-muted">{t('outstanding.col.gstin')}</dt>
          <dd className="tabular-nums text-text">{party.gstin ?? t('partyStatement.party.noGstin')}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-text-muted">{t('partyStatement.party.address')}</dt>
          <dd className="min-w-0 text-text">{party.billingAddress ?? t('partyStatement.party.noAddress')}</dd>
        </div>
      </dl>
    </section>
  );
}

type EntryRow = Record<string, unknown> & { entry?: PartyStatementRow };

/** The entries table (D2): opening row, entries with running Dr/Cr balance, totals, closing. */
export function StatementEntries({ data, pagination }: { data: PartyStatementResponse; pagination: TablePaginationConfig }) {
  const { t } = useAppTranslation('reports');

  const columns: ReportTableColumn<EntryRow>[] = [
    { key: 'date', header: t('cashBook.col.date'), kind: 'date' },
    { key: 'type', header: t('cashBook.col.type'), render: (r) => (r.data.entry ? <VoucherTypeBadge type={r.data.entry.type} /> : null) },
    {
      key: 'number',
      header: t('cashBook.col.number'),
      render: (r) =>
        r.data.entry ? (
          <DrillLink to={`/accounting/vouchers/${r.data.entry.voucherId}`} permission="accounting.view">
            <VoucherNumber number={r.data.entry.number} />
          </DrillLink>
        ) : null,
    },
    {
      key: 'document',
      header: t('partyStatement.col.document'),
      render: (r) => {
        const doc = r.data.entry?.document;
        if (!doc) return null;
        const link = DOCUMENT_LINK[doc.type];
        const label = doc.number ?? t('registers.noNumber');
        return link ? (
          <DrillLink to={`${link.base}/${doc.id}`} permission={link.permission}>
            {label}
          </DrillLink>
        ) : (
          <span>{label}</span>
        );
      },
    },
    { key: 'particulars', header: t('cashBook.col.particulars'), render: (r) => <span>{String(r.data.particulars ?? r.data.label ?? '')}</span> },
    { key: 'narration', header: t('cashBook.col.narration') },
    { key: 'debit', header: t('partyStatement.col.debit'), kind: 'money' },
    { key: 'credit', header: t('partyStatement.col.credit'), kind: 'money' },
    { key: 'balance', header: t('cashBook.col.balance'), kind: 'balance' },
  ];

  const opening = data.page > 1 ? data.pageOpening : data.opening;
  const rows: ReportTableRow<EntryRow>[] = [
    { id: 'opening', kind: 'group', data: { label: data.page > 1 ? t('cashBook.broughtForward') : t('cashBook.opening'), balance: opening } },
    ...data.data.map<ReportTableRow<EntryRow>>((e, i) => ({
      id: `${e.voucherId}-${i}`,
      kind: 'data',
      data: {
        date: e.date,
        particulars: e.particulars,
        narration: e.narration ?? '',
        debit: hasValue(e.debit) ? e.debit : '',
        credit: hasValue(e.credit) ? e.credit : '',
        balance: e.balance,
        entry: e,
      },
    })),
    { id: 'totals', kind: 'total', data: { label: t('cashBook.totals'), debit: data.totals.debit, credit: data.totals.credit } },
    { id: 'closing', kind: 'total', data: { label: t('cashBook.closing'), balance: data.closing } },
  ];

  return <ReportTable columns={columns} rows={rows} caption={t('partyStatement.caption.entries')} pagination={pagination} />;
}

type OpenRow = Record<string, unknown> & { bill?: OutstandingBillRow };

function useOpenColumns(): ReportTableColumn<OpenRow>[] {
  const { t } = useAppTranslation('reports');
  return [
    {
      key: 'number',
      header: t('outstanding.col.number'),
      render: (r) => {
        const bill = r.data.bill;
        if (!bill) return null;
        const link = DOC_LINK[bill.targetType];
        return (
          <DrillLink to={`${link.base}/${bill.targetId}`} permission={link.permission}>
            {bill.number ?? t('registers.noNumber')}
          </DrillLink>
        );
      },
    },
    { key: 'date', header: t('outstanding.col.date'), kind: 'date' },
    { key: 'dueDate', header: t('outstanding.col.dueDate'), kind: 'date' },
    { key: 'partyAmount', header: t('outstanding.col.amount'), kind: 'money' },
    { key: 'settled', header: t('partyStatement.col.settled'), kind: 'money' },
    { key: 'balance', header: t('outstanding.col.balance'), kind: 'money' },
    {
      key: 'overdueDays',
      header: t('outstanding.col.daysOverdue'),
      kind: 'count',
      render: (r) => (r.data.bill && r.data.bill.overdueDays > 0 ? <span className="tabular-nums">{r.data.bill.overdueDays}</span> : <span className="text-text-muted">-</span>),
    },
    { key: 'bucket', header: t('outstanding.col.bucket'), align: 'left', render: (r) => (r.data.bill ? <BucketChip bucket={r.data.bill.bucket} /> : null) },
  ];
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col rounded-md border border-border bg-surface-muted px-3 py-2">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className={cn('tabular-nums text-text', strong ? 'text-base font-semibold' : 'text-sm')}>{formatMoney(value)}</dd>
    </div>
  );
}

/** One open-items block (D2): the open documents as at the end date, bucket totals and On account. A `both` party gets two. */
export function OpenItemsBlock({ block, asOf }: { block: PartyStatementOpenItems; asOf: string }) {
  const { t } = useAppTranslation('reports');
  const columns = useOpenColumns();
  const rows: ReportTableRow<OpenRow>[] = block.items.map((bill) => ({
    id: `${bill.targetType}-${bill.targetId}`,
    kind: 'data',
    data: { ...bill, bill },
  }));
  return (
    <div className="flex flex-col gap-3" data-testid={`open-items-${block.side}`}>
      <h3 className="text-base font-semibold text-text">{t(`partyStatement.open.title.${block.side}`, { date: formatDate(asOf) })}</h3>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Figure label={t('ageing.buckets.not_due')} value={block.notDue} />
        <Figure label={t('ageing.buckets.d0_30')} value={block.buckets.d0_30} />
        <Figure label={t('ageing.buckets.d31_60')} value={block.buckets.d31_60} />
        <Figure label={t('ageing.buckets.d61_90')} value={block.buckets.d61_90} />
        <Figure label={t('ageing.buckets.d90_plus')} value={block.buckets.d90_plus} />
        <Figure label={t('partyStatement.open.openTotal')} value={block.openTotal} strong />
      </dl>
      {block.items.length === 0 ? (
        <p className="text-sm text-text-muted">{t('partyStatement.open.none')}</p>
      ) : (
        <ReportTable columns={columns} rows={rows} caption={t(`partyStatement.caption.open.${block.side}`)} />
      )}
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2 text-sm">
          <dt className="text-text-muted" title={t('outstanding.col.onAccountHint')}>
            {t('outstanding.col.onAccount')}
          </dt>
          <dd className="tabular-nums text-text">{formatMoney(block.onAccount)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold">
          <dt className="text-text">{t('outstanding.col.net')}</dt>
          <dd className="tabular-nums text-text">{formatMoney(block.netOutstanding)}</dd>
        </div>
      </dl>
    </div>
  );
}
