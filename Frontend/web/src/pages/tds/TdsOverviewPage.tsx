import type { TdsDepositView, TdsEntryView, TdsPendingRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Plus, Scissors } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { TdsMonths, TdsSteps } from './TdsSteps.js';
import {
  TdsDepositStateChip,
  TdsEntryStateChip,
  TdsPeriodBar,
  useCancelTdsDeposit,
  useCancelTdsEntry,
  useIncludeTdsDocument,
  useMatchTdsEntry,
  useTdsDeposits,
  useTdsEntries,
  useTdsPending,
  useTdsPeriod,
  useTdsSections,
  useTdsSummary,
} from '../../entities/tds/index.js';
import { ChallanDialog, ExcludeDocumentDialog, ExportTdsButton } from '../../features/manage-tds-records/index.js';
import { PayTdsDialog } from '../../features/pay-tds/index.js';
import { RecordTdsDialog } from '../../features/record-tds/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { htmlLang, translateApiError, useTdsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, sumMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, CardSkeleton, DataTable, EmptyState, PageHeader, ReasonDialog, SectionCard, toast } from '../../shared/ui/index.js';

const LINK = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const noSort = { sort: null, onSortChange: () => undefined } as const;

type Open =
  | { type: 'record'; row: TdsPendingRow | null }
  | { type: 'exclude'; row: TdsPendingRow }
  | { type: 'pay'; entries: TdsEntryView[] }
  | { type: 'challan'; deposit: TdsDepositView }
  | { type: 'cancelEntry'; entry: TdsEntryView }
  | { type: 'cancelDeposit'; deposit: TdsDepositView };

/** `/tds?kind=&year=&quarter=` (T-4902): one quarter of tax deducted or collected, as three steps: record, pay, prepare the return. */
export function TdsOverviewPage() {
  const { t, i18n } = useTdsTranslation();
  const { period, setPeriod, search } = useTdsPeriod();
  const { kind } = period;
  const canRecord = useAllPermissions(['tds.create', 'accounting.create']);
  const canEdit = usePermission('tds.edit');
  const summary = useTdsSummary(period);
  const pending = useTdsPending(period);
  const entries = useTdsEntries(period);
  const deposits = useTdsDeposits(period);
  const sections = useTdsSections();
  const include = useIncludeTdsDocument();
  const match = useMatchTdsEntry();
  const canMatch = usePermission('banking.edit');
  const cancelEntry = useCancelTdsEntry();
  const cancelDeposit = useCancelTdsDeposit();
  const [open, setOpen] = useState<Open | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const close = () => setOpen(null);
  const canPost = summary.data?.canPost ?? false;

  useEffect(() => setSelected(new Set()), [search]);

  const nameOf = useMemo(() => new Map((sections.data ?? []).map((s) => [s.code, s.name])), [sections.data]);
  // Only what is still payable counts as chosen, even if a row changed since it was ticked.
  const chosen = (entries.data ?? []).filter((e) => e.state === 'recorded' && selected.has(e.id));

  const pendingColumns = useMemo<ColumnDef<TdsPendingRow, unknown>[]>(
    () => [
      { id: 'party', header: t('tds:col.party'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('tds:col.party') } },
      {
        id: 'document',
        header: t('tds:col.document'),
        cell: ({ row }) => `${row.original.sourceNumber ?? ''} · ${formatDate(row.original.documentDate)}`,
        meta: { mobile: 'subtitle', label: t('tds:col.document') },
      },
      { id: 'section', header: t('tds:col.section'), cell: ({ row }) => nameOf.get(row.original.sectionCode) ?? row.original.sectionCode, meta: { mobile: 'detail', label: t('tds:col.section') } },
      { id: 'base', header: t('tds:col.base'), cell: ({ row }) => formatMoney(row.original.base), meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.base') } },
      { id: 'rate', header: t('tds:col.rate'), cell: ({ row }) => formatPercent(row.original.rate), meta: { kind: 'number', align: 'right', mobile: 'detail', label: t('tds:col.rate') } },
      { id: 'tax', header: t('tds:col.tax'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.tax)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.tax') } },
    ],
    [t, nameOf],
  );

  const entryColumns = useMemo<ColumnDef<TdsEntryView, unknown>[]>(
    () => [
      { id: 'party', header: t('tds:col.party'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('tds:col.party') } },
      { id: 'date', header: t('tds:col.date'), cell: ({ row }) => formatDate(row.original.deductionDate), meta: { kind: 'date', mobile: 'subtitle', label: t('tds:col.date') } },
      { id: 'section', header: t('tds:col.section'), cell: ({ row }) => nameOf.get(row.original.sectionCode) ?? row.original.sectionCode, meta: { mobile: 'detail', label: t('tds:col.section') } },
      { id: 'base', header: t('tds:col.base'), cell: ({ row }) => formatMoney(row.original.base), meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.base') } },
      { id: 'tax', header: t('tds:col.tax'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.tax)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.tax') } },
      {
        id: 'voucher',
        header: t('tds:col.voucher'),
        cell: ({ row }) => (
          <Link to={`/accounting/vouchers/${row.original.voucherId}`} className={LINK}>
            {row.original.voucherNumber ?? t('tds:entryState.draft')}
          </Link>
        ),
        meta: { mobile: 'detail', label: t('tds:col.voucher') },
      },
      { id: 'state', header: t('tds:col.state'), cell: ({ row }) => <TdsEntryStateChip state={row.original.state} />, meta: { kind: 'status', mobile: 'detail', label: t('tds:col.state') } },
    ],
    [t, nameOf],
  );

  const depositColumns = useMemo<ColumnDef<TdsDepositView, unknown>[]>(
    () => [
      { id: 'date', header: t('tds:col.paidOn'), cell: ({ row }) => formatDate(row.original.depositDate), meta: { kind: 'date', mobile: 'title', label: t('tds:col.paidOn') } },
      { id: 'account', header: t('tds:col.account'), cell: ({ row }) => row.original.bankLedgerName, meta: { mobile: 'subtitle', label: t('tds:col.account') } },
      {
        id: 'challan',
        header: t('tds:col.challan'),
        cell: ({ row }) => (row.original.bsrCode && row.original.challanSerial ? `${row.original.bsrCode} / ${row.original.challanSerial}` : t('tds:challan.missing')),
        meta: { mobile: 'detail', label: t('tds:col.challan') },
      },
      { id: 'tax', header: t('tds:col.tax'), cell: ({ row }) => formatMoney(row.original.tax), meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.tax') } },
      {
        id: 'extra',
        header: t('tds:col.extra'),
        cell: ({ row }) => formatMoney(sumMoney([row.original.interest, row.original.fee])),
        meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.extra') },
      },
      { id: 'total', header: t('tds:col.total'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.total)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:col.total') } },
      { id: 'state', header: t('tds:col.state'), cell: ({ row }) => <TdsDepositStateChip state={row.original.state} />, meta: { kind: 'status', mobile: 'detail', label: t('tds:col.state') } },
    ],
    [t],
  );

  const failed = [summary, pending, entries, deposits, sections].find((q) => q.isError);
  const excluded = pending.data?.excluded ?? [];
  const parties = summary.data?.partiesWithoutSection ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Scissors}
        title={t('tds:page.title')}
        description={t(`tds:page.description.${kind}`)}
        primaryAction={
          canRecord ? (
            <Button type="button" disabled={!summary.data} onClick={() => setOpen({ type: 'record', row: null })}>
              <Plus aria-hidden="true" className="size-4" />
              {t('tds:page.recordOther')}
            </Button>
          ) : null
        }
        secondaryActions={<ExportTdsButton period={period} summary={summary.data} />}
      />
      <TdsPeriodBar period={period} onChange={setPeriod} />

      {failed ? (
        <ApiErrorState
          error={failed.error}
          onRetry={() => void Promise.all([summary, pending, entries, deposits, sections].filter((q) => q.isError).map((q) => q.refetch()))}
          what={t('tds:page.what')}
        />
      ) : (
        <>
          {summary.data ? (
            <>
              <TdsSteps summary={summary.data} />
              {parties > 0 ? (
                <Alert
                  tone="info"
                  title={t(`tds:page.noSection.${kind}`, { count: parties })}
                  description={
                    <Link to={`/tds/parties${search}`} className={LINK}>
                      {t('tds:page.noSectionLink')}
                    </Link>
                  }
                />
              ) : null}
            </>
          ) : (
            <CardSkeleton className="h-32" />
          )}

          <SectionCard title={t('tds:pending.title')} description={t(`tds:pending.description.${kind}`)}>
            <div className="flex flex-col gap-3">
              <DataTable
                {...noSort}
                columns={pendingColumns}
                data={pending.data?.items ?? []}
                loading={pending.isPending}
                getRowId={(r) => r.sourceId}
                emptyState={<EmptyState variant="inline" icon={CheckCircle2} title={t('tds:pending.empty')} description={t('tds:pending.emptyHint')} />}
                rowActions={(row) => (
                  <div className="flex justify-end gap-2">
                    {canEdit ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'exclude', row })}>
                        {t('tds:pending.exclude')}
                      </Button>
                    ) : null}
                    {canRecord ? (
                      <Button type="button" size="sm" disabled={!summary.data} onClick={() => setOpen({ type: 'record', row })}>
                        {t('tds:pending.record')}
                      </Button>
                    ) : null}
                  </div>
                )}
              />
              {excluded.length > 0 ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-text-muted">{t('tds:pending.excluded', { count: excluded.length })}</summary>
                  <ul className="mt-2 flex flex-col divide-y divide-border">
                    {excluded.map((x) => (
                      <li key={x.sourceId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          {x.partyName} · {x.sourceNumber} · {formatMoney(x.documentAmount)} · {t(`tds:exclusionReason.${x.reason}`)}
                          {x.note ? ` · ${x.note}` : ''}
                        </span>
                        {canEdit ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={include.isPending}
                            onClick={() =>
                              include.mutate(
                                { kind, sourceType: x.sourceType, sourceId: x.sourceId },
                                { onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }) },
                              )
                            }
                          >
                            {t('tds:pending.include')}
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard
            title={t(`tds:entries.title.${kind}`)}
            description={t('tds:entries.description')}
            actions={
              canRecord ? (
                <Button type="button" size="sm" disabled={chosen.length === 0} onClick={() => setOpen({ type: 'pay', entries: chosen })}>
                  {chosen.length > 0 ? t('tds:entries.payChosen', { count: chosen.length, tax: formatMoney(sumMoney(chosen.map((e) => e.tax))) }) : t('tds:entries.pay')}
                </Button>
              ) : null
            }
          >
            <div className="flex flex-col gap-4">
              {summary.data ? <TdsMonths summary={summary.data} language={htmlLang(i18n.language)} /> : null}
              <DataTable
                {...noSort}
                columns={entryColumns}
                data={entries.data ?? []}
                loading={entries.isPending}
                getRowId={(r) => r.id}
                {...(canRecord
                  ? {
                      selection: {
                        selectedIds: selected,
                        onSelectedIdsChange: setSelected,
                        isRowSelectable: (r: TdsEntryView) => r.state === 'recorded',
                        getRowLabel: (r: TdsEntryView) => `${r.partyName}, ${formatMoney(r.tax)}`,
                      },
                    }
                  : {})}
                emptyState={<EmptyState variant="inline" title={t('tds:entries.empty')} />}
                rowActions={(row) =>
                  canEdit ? (
                    <div className="flex justify-end gap-2">
                      {row.unmatched && canMatch ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={match.isPending}
                          onClick={() =>
                            match.mutate(row.id, {
                              onSuccess: (r) => toast({ tone: r.matchedToBill ? 'success' : 'info', title: t(r.matchedToBill ? 'tds:match.done' : 'tds:match.none') }),
                              onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
                            })
                          }
                        >
                          {t('tds:match.button')}
                        </Button>
                      ) : null}
                      {!row.onInvoice && (row.state === 'recorded' || row.state === 'draft') ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'cancelEntry', entry: row })}>
                          {t('tds:cancel.button')}
                        </Button>
                      ) : null}
                    </div>
                  ) : null
                }
              />
            </div>
          </SectionCard>

          <SectionCard title={t('tds:deposits.title')} description={t('tds:deposits.description')}>
            <DataTable
              {...noSort}
              columns={depositColumns}
              data={deposits.data ?? []}
              loading={deposits.isPending}
              getRowId={(r) => r.id}
              emptyState={<EmptyState variant="inline" title={t('tds:deposits.empty')} />}
              rowActions={(row) =>
                canEdit && row.state !== 'cancelled' ? (
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'challan', deposit: row })}>
                      {t('tds:challan.button')}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'cancelDeposit', deposit: row })}>
                      {t('tds:cancel.button')}
                    </Button>
                  </div>
                ) : null
              }
            />
          </SectionCard>
          <p className="text-xs text-text-muted">{t('tds:page.notFiled')}</p>
        </>
      )}

      {open?.type === 'record' ? <RecordTdsDialog kind={kind} row={open.row} canPost={canPost} onClose={close} /> : null}
      {open?.type === 'exclude' ? <ExcludeDocumentDialog kind={kind} row={open.row} onClose={close} /> : null}
      {open?.type === 'pay' ? <PayTdsDialog kind={kind} entries={open.entries} canPost={canPost} onClose={close} /> : null}
      {open?.type === 'challan' ? <ChallanDialog deposit={open.deposit} onClose={close} /> : null}
      {open?.type === 'cancelEntry' || open?.type === 'cancelDeposit' ? (
        <ReasonDialog
          open
          onOpenChange={(next) => !next && close()}
          tone="danger"
          title={t(open.type === 'cancelEntry' ? 'tds:cancel.entryTitle' : 'tds:cancel.depositTitle')}
          description={t(open.type === 'cancelEntry' ? 'tds:cancel.entryHint' : 'tds:cancel.depositHint')}
          reasonLabel={t('tds:cancel.reason')}
          confirmLabel={t('tds:cancel.confirm')}
          cancelLabel={t('tds:cancel.keep')}
          onSubmit={async (reason) => {
            if (open.type === 'cancelEntry') await cancelEntry.mutateAsync({ id: open.entry.id, reason });
            else await cancelDeposit.mutateAsync({ id: open.deposit.id, reason });
            close();
            toast({ tone: 'success', title: t('tds:cancel.done') });
          }}
        />
      ) : null}
    </div>
  );
}
