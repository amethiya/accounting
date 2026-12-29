import { assetDisposeBody } from '@books/shared';
import type { AssetDetail } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { AssetForm } from './AssetForm.js';
import { LedgerCombobox } from '../../entities/ledger/index.js';
import type { LedgerOption } from '../../entities/ledger/index.js';
import { disposeAsset, getAsset, listAssetCategories, undoAssetDisposal, updateAsset } from '../../shared/api/fixed-assets.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { absMoney, formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonDialog, SectionCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

/** `/fixed-assets/register/:id`: one asset, its depreciation, and selling or scrapping it. */
export function AssetPage() {
  const { t } = useAssetsTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['assets', 'one', id], (signal) => getAsset(id, signal));
  const categories = useModuleQuery(['assets', 'categories'], listAssetCategories);
  const [open, setOpen] = useState<'edit' | 'dispose' | 'undo' | null>(null);
  const save = useModuleMutation((body: Parameters<typeof updateAsset>[1]) => updateAsset(id, body));
  const dispose = useModuleMutation((body: Parameters<typeof disposeAsset>[1]) => disposeAsset(id, body));
  const undo = useModuleMutation((body: Parameters<typeof undoAssetDisposal>[1]) => undoAssetDisposal(id, body));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('assets:what')} />;
  const a = query.data;
  if (!a) return <PageSkeleton variant="detail" />;
  const loss = a.disposal?.gainOrLoss.startsWith('-') === true;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/fixed-assets/register" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('assets:detail.back')}
      </Link>
      <SectionCard
        title={a.name}
        description={a.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={a.status === 'active' ? 'success' : 'neutral'}>{t(`assets:status.${a.status}`)}</StatusChip>
            {a.status === 'active' ? (
              <>
                <Can permission="fixedassets.edit">
                  <Button variant="secondary" onClick={() => setOpen('edit')}>
                    {t('assets:detail.edit')}
                  </Button>
                </Can>
                <Can permission="fixedassets.approve">
                  <Button variant="secondary" onClick={() => setOpen('dispose')}>
                    {t('assets:dispose.action')}
                  </Button>
                </Can>
              </>
            ) : (
              <Can permission="fixedassets.delete">
                <Button variant="secondary" onClick={() => setOpen('undo')}>
                  {t('assets:dispose.undo')}
                </Button>
              </Can>
            )}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('assets:field.category'), value: a.category.name },
            { label: t('assets:field.cost'), value: formatMoney(a.cost) },
            { label: t('assets:field.accumulated'), value: formatMoney(a.accumulated) },
            { label: t('assets:field.bookValue'), value: formatMoney(a.bookValue) },
            { label: t('assets:field.purchaseDate'), value: formatDate(a.purchaseDate) },
            { label: t('assets:field.putToUseDate'), value: formatDate(a.putToUseDate) },
            { label: t('assets:field.method'), value: t(`assets:method.${a.method}`) },
            { label: t('assets:field.lifeYears'), value: a.lifeYears },
            { label: t('assets:field.residualValue'), value: formatMoney(a.residualValue) },
            ...(a.supplier ? [{ label: t('assets:field.supplier'), value: a.supplier.name }] : []),
            ...(a.location ? [{ label: t('assets:field.location'), value: a.location }] : []),
            ...(a.serialNumber ? [{ label: t('assets:field.serialNumber'), value: a.serialNumber }] : []),
            ...(a.notes ? [{ label: t('assets:field.notes'), value: a.notes }] : []),
            ...(a.disposal
              ? [
                  { label: t('assets:dispose.disposedOn'), value: formatDate(a.disposal.date) },
                  { label: t('assets:dispose.soldFor'), value: formatMoney(a.disposal.saleAmount) },
                  { label: t(loss ? 'assets:dispose.loss' : 'assets:dispose.gain'), value: formatMoney(absMoney(a.disposal.gainOrLoss)) },
                  { label: t('common:record.viewVoucher'), value: <VoucherLink id={a.disposal.voucherId} /> },
                ]
              : []),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('assets:detail.history')}>
        <PlainTable<AssetDetail['entries'][number]>
          tableId="assets.entries"
          rows={a.entries}
          emptyTitle={t('assets:detail.noHistory')}
          columns={[
            col('from', t('assets:detail.from'), (r) => formatDate(r.fromDate), { kind: 'date', mobile: 'title' }),
            col('to', t('assets:detail.to'), (r) => formatDate(r.toDate), { kind: 'date', mobile: 'subtitle' }),
            col('amount', t('assets:detail.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
            col('after', t('assets:detail.valueAfter'), (r) => formatMoney(r.bookValueAfter), { kind: 'money' }),
            col('voucher', t('common:record.viewVoucher'), (r) => <VoucherLink id={r.voucherId} />),
          ]}
        />
      </SectionCard>

      <Drawer open={open === 'edit'} onOpenChange={(o) => setOpen(o ? 'edit' : null)} size="lg" title={t('assets:detail.edit')}>
        <div className="flex flex-col gap-4">
          {a.locked ? <Alert tone="info" title={t('assets:detail.locked')} /> : null}
          <AssetForm
            categories={categories.data?.data ?? []}
            asset={a}
            onCancel={() => setOpen(null)}
            onSubmit={async (body) => {
              await save.mutateAsync({ ...body, version: a.version });
              toast({ tone: 'success', title: t('common:record.saved') });
              setOpen(null);
            }}
          />
        </div>
      </Drawer>
      <Drawer open={open === 'dispose'} onOpenChange={(o) => setOpen(o ? 'dispose' : null)} title={t('assets:dispose.title')} description={t('assets:dispose.body')}>
        <Form
          columns={1}
          schema={assetDisposeBody}
          initialValues={{ date: todayIso(), saleAmount: '', proceedsLedgerId: null as LedgerOption | null, reason: '', version: a.version }}
          submitLabel={t('assets:dispose.action')}
          onCancel={() => setOpen(null)}
          onSubmit={async (body) => {
            await dispose.mutateAsync(body);
            toast({ tone: 'success', title: t('assets:dispose.done') });
            setOpen(null);
          }}
          fields={[
            { name: 'date', label: t('assets:dispose.date'), type: 'date', required: true, validation: { max: todayIso(), message: t('assets:dispose.dateFuture') } },
            { name: 'saleAmount', label: t('assets:dispose.saleAmount'), type: 'money', hint: t('assets:dispose.saleHint') },
            {
              name: 'proceedsLedgerId',
              label: t('assets:dispose.proceeds'),
              hint: t('assets:dispose.proceedsHint'),
              type: 'custom',
              render: ({ value, onChange }) => <LedgerCombobox value={value as LedgerOption | null} onChange={onChange} clearable />,
            },
            { name: 'reason', label: t('assets:dispose.reason'), type: 'textarea', validation: { maxLength: 500 } },
          ]}
        />
      </Drawer>
      <ReasonDialog
        open={open === 'undo'}
        onOpenChange={(o) => setOpen(o ? 'undo' : null)}
        title={t('assets:dispose.undo')}
        description={t('assets:dispose.undoBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('assets:dispose.undo')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          await undo.mutateAsync({ reason, version: a.version });
          toast({ tone: 'success', title: t('assets:dispose.undone') });
          setOpen(null);
        }}
      />
    </div>
  );
}
