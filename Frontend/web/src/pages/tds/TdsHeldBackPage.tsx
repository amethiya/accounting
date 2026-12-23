import { tdsTaxYearLabel } from '@books/shared';
import type { TdsHeldEntry, TdsHeldSuggestion } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BadgeCheck, Download, FileCheck, HandCoins, Hourglass, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { invoicePath } from '../../entities/sales-document/index.js';
import { TdsHeldChip, TdsYearSelect, useCancelTdsHeld, useMatchTdsHeld, useTdsHeld, useTdsPeriod } from '../../entities/tds/index.js';
import { HeldProofDialog, RecordHeldTaxDialog } from '../../features/record-held-tax/index.js';
import { exportTdsHeld } from '../../shared/api/tds.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useTdsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney, formatPercent } from '../../shared/lib/money.js';
import { ApiErrorState, Button, ConfirmDialog, DataTable, EmptyState, PageHeader, ReasonDialog, SectionCard, StatCard, toast } from '../../shared/ui/index.js';

const LINK = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const noSort = { sort: null, onSortChange: () => undefined } as const;

type Open = { type: 'record'; from: TdsHeldSuggestion | null } | { type: 'proof'; entry: TdsHeldEntry } | { type: 'cancel'; entry: TdsHeldEntry } | { type: 'export' };

/** `/tds/held-back` (T-5502): tax customers held back before paying us, and the proof needed to claim it. */
export function TdsHeldBackPage() {
  const { t } = useTdsTranslation();
  const { period, setPeriod } = useTdsPeriod();
  const { taxYear } = period;
  const held = useTdsHeld(taxYear);
  const canRecord = useAllPermissions(['tds.create', 'accounting.create']);
  const canEdit = usePermission('tds.edit');
  const canMatch = usePermission('banking.edit');
  const canExport = usePermission('tds.export');
  const match = useMatchTdsHeld();
  const cancel = useCancelTdsHeld();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const failed = (error: unknown) => toast({ tone: 'danger', title: translateApiError(error) });
  const download = useMutation({
    mutationFn: async () => {
      const file = await exportTdsHeld(taxYear);
      saveBlob(file.blob, file.contentDisposition, `tds-held-back-${taxYear}.xlsx`);
    },
    onError: failed,
    onSettled: close,
  });
  const data = held.data;

  const suggestionColumns = useMemo<ColumnDef<TdsHeldSuggestion, unknown>[]>(
    () => [
      { id: 'customer', header: t('tds:held.col.customer'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('tds:held.col.customer') } },
      { id: 'invoice', header: t('tds:held.col.invoice'), cell: ({ row }) => `${row.original.invoiceNumber} · ${formatDate(row.original.invoiceDate)}`, meta: { mobile: 'subtitle', label: t('tds:held.col.invoice') } },
      { id: 'unpaid', header: t('tds:held.col.unpaid'), cell: ({ row }) => formatMoney(row.original.unpaid), meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:held.col.unpaid') } },
      { id: 'rate', header: t('tds:held.col.looksLike'), cell: ({ row }) => t('tds:record.taxAt', { rate: formatPercent(row.original.rate) }), meta: { mobile: 'detail', label: t('tds:held.col.looksLike') } },
    ],
    [t],
  );
  const entryColumns = useMemo<ColumnDef<TdsHeldEntry, unknown>[]>(
    () => [
      { id: 'customer', header: t('tds:held.col.customer'), cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>, meta: { mobile: 'title', label: t('tds:held.col.customer') } },
      { id: 'date', header: t('tds:col.date'), cell: ({ row }) => formatDate(row.original.heldOn), meta: { kind: 'date', mobile: 'subtitle', label: t('tds:col.date') } },
      {
        id: 'invoice',
        header: t('tds:held.col.invoice'),
        cell: ({ row }) =>
          row.original.invoiceId ? (
            <Link to={invoicePath(row.original.invoiceId)} className={LINK}>
              {row.original.invoiceNumber}
            </Link>
          ) : (
            '—'
          ),
        meta: { mobile: 'detail', label: t('tds:held.col.invoice') },
      },
      { id: 'tax', header: t('tds:held.col.tax'), cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.tax)}</span>, meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:held.col.tax') } },
      { id: 'certificate', header: t('tds:held.col.certificate'), cell: ({ row }) => row.original.certificateNumber ?? '—', meta: { mobile: 'detail', label: t('tds:held.col.certificate') } },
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
      { id: 'state', header: t('tds:col.state'), cell: ({ row }) => <TdsHeldChip entry={row.original} />, meta: { kind: 'status', mobile: 'detail', label: t('tds:col.state') } },
    ],
    [t],
  );
  const cards = [
    { key: 'total', icon: HandCoins, tone: 'primary' },
    { key: 'waiting', icon: Hourglass, tone: 'warning' },
    { key: 'certificate', icon: FileCheck, tone: 'info' },
    { key: 'confirmed', icon: BadgeCheck, tone: 'success' },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={HandCoins}
        title={t('tds:held.title')}
        description={t('tds:held.description')}
        primaryAction={
          canRecord ? (
            <Button type="button" disabled={!data} onClick={() => setOpen({ type: 'record', from: null })}>
              <Plus aria-hidden="true" className="size-4" />
              {t('tds:held.record.button')}
            </Button>
          ) : null
        }
        secondaryActions={
          canExport ? (
            <Button type="button" variant="outline" disabled={!data} onClick={() => setOpen({ type: 'export' })}>
              <Download aria-hidden="true" className="size-4" />
              {t('tds:held.export.button')}
            </Button>
          ) : null
        }
      />
      <TdsYearSelect taxYear={taxYear} onChange={(year) => setPeriod({ taxYear: year })} />

      {held.isError ? (
        <ApiErrorState error={held.error} onRetry={() => void held.refetch()} what={t('tds:held.what')} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((c) => (
              <StatCard key={c.key} icon={c.icon} tone={c.tone} label={t(`tds:held.stat.${c.key}`)} value={data ? formatMoney(data[c.key]) : '—'} description={t(`tds:held.statHint.${c.key}`)} loading={held.isPending} />
            ))}
          </div>
          {data && data.suggestions.length > 0 ? (
            <SectionCard title={t('tds:held.suggest.title')} description={t('tds:held.suggest.description')}>
              <DataTable
                {...noSort}
                columns={suggestionColumns}
                data={data.suggestions}
                getRowId={(r) => r.invoiceId}
                rowActions={(row) =>
                  canRecord ? (
                    <Button type="button" size="sm" onClick={() => setOpen({ type: 'record', from: row })}>
                      {t('tds:pending.record')}
                    </Button>
                  ) : null
                }
              />
            </SectionCard>
          ) : null}
          <SectionCard title={t('tds:held.entries.title')} description={t('tds:held.entries.description')}>
            <DataTable
              {...noSort}
              columns={entryColumns}
              data={data?.entries ?? []}
              loading={held.isPending}
              getRowId={(r) => r.id}
              emptyState={<EmptyState variant="inline" icon={HandCoins} title={t('tds:held.entries.empty')} description={t('tds:held.entries.emptyHint')} />}
              rowActions={(row) =>
                canEdit && row.state !== 'cancelled' ? (
                  <div className="flex justify-end gap-2">
                    {row.unmatched && canMatch ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={match.isPending}
                        onClick={() =>
                          match.mutate(row.id, {
                            onSuccess: (e) => toast({ tone: e.unmatched ? 'info' : 'success', title: t(e.unmatched ? 'tds:held.match.none' : 'tds:held.match.done') }),
                            onError: failed,
                          })
                        }
                      >
                        {t('tds:held.match.button')}
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'proof', entry: row })}>
                      {t('tds:held.proof.button')}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setOpen({ type: 'cancel', entry: row })}>
                      {t('tds:cancel.button')}
                    </Button>
                  </div>
                ) : null
              }
            />
          </SectionCard>
          <p className="text-xs text-text-muted">{t('tds:held.notFiled')}</p>
        </>
      )}

      {open?.type === 'record' ? <RecordHeldTaxDialog from={open.from} canPost={data?.canPost ?? false} onClose={close} /> : null}
      {open?.type === 'proof' ? <HeldProofDialog entry={open.entry} onClose={close} /> : null}
      {open?.type === 'export' ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          title={t('tds:held.export.title', { year: tdsTaxYearLabel(taxYear) })}
          description={t('tds:held.export.description')}
          confirmLabel={t('tds:export.confirm')}
          pending={download.isPending}
          onConfirm={() => download.mutate()}
        />
      ) : null}
      {open?.type === 'cancel' ? (
        <ReasonDialog
          open
          onOpenChange={(next) => !next && close()}
          tone="danger"
          title={t('tds:cancel.entryTitle')}
          description={t('tds:held.cancelHint')}
          reasonLabel={t('tds:cancel.reason')}
          confirmLabel={t('tds:cancel.confirm')}
          cancelLabel={t('tds:cancel.keep')}
          onSubmit={async (reason) => {
            await cancel.mutateAsync({ id: open.entry.id, reason });
            close();
            toast({ tone: 'success', title: t('tds:cancel.done') });
          }}
        />
      ) : null}
    </div>
  );
}
