import type { DepreciationPreview, DepreciationRunView } from '@books/shared';
import { useState } from 'react';

import { listDepreciationRuns, postDepreciation, previewDepreciation, undoDepreciation } from '../../shared/api/fixed-assets.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useAssetsTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, ConfirmDialog, FormField, Input, PlainTable, ReasonDialog, SectionCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

/** `/fixed-assets/depreciation`: what is due up to a date, posting it as one entry, and earlier runs. */
export function DepreciationPage() {
  const { t } = useAssetsTranslation();
  const [to, setTo] = useState(todayIso());
  const [confirming, setConfirming] = useState(false);
  const [undoing, setUndoing] = useState<DepreciationRunView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = useModuleQuery(['assets', 'preview', to], (signal) => previewDepreciation(to, signal), isIsoDate(to));
  const runs = useModuleQuery(['assets', 'runs'], listDepreciationRuns);
  const post = useModuleMutation(postDepreciation);
  const undo = useModuleMutation(({ id, ...body }: { id: string; reason: string; version: number }) => undoDepreciation(id, body));
  const due = preview.data;

  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        title={t('assets:run.preview')}
        actions={
          <Can permission="fixedassets.approve">
            <Button disabled={!due || due.rows.length === 0 || preview.isFetching} onClick={() => setConfirming(true)}>
              {t('assets:run.post')}
            </Button>
          </Can>
        }
      >
        <div className="flex flex-col gap-4">
          {error ? <Alert tone="danger" title={error} /> : null}
          <FormField label={t('assets:run.to')} className="max-w-xs">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </FormField>
          {preview.isError ? (
            <ApiErrorState error={preview.error} onRetry={() => void preview.refetch()} what={t('assets:run.preview')} />
          ) : (
            <PlainTable<DepreciationPreview['rows'][number]>
              tableId="assets.preview"
              rows={due?.rows ?? []}
              loading={preview.isLoading}
              emptyTitle={t('assets:run.none')}
              totals={due && due.rows.length > 0 ? { label: t('assets:run.total'), cells: { amount: formatMoney(due.total) } } : undefined}
              columns={[
                col('name', t('assets:field.name'), (r) => r.name, { mobile: 'title' }),
                col('code', t('assets:field.code'), (r) => r.code, { mobile: 'subtitle' }),
                col('from', t('assets:detail.from'), (r) => formatDate(r.fromDate), { kind: 'date' }),
                col('before', t('assets:run.valueBefore'), (r) => formatMoney(r.bookValueBefore), { kind: 'money' }),
                col('amount', t('assets:tab.depreciation'), (r) => formatMoney(r.amount), { kind: 'money' }),
                col('after', t('assets:detail.valueAfter'), (r) => formatMoney(r.bookValueAfter), { kind: 'money' }),
              ]}
            />
          )}
        </div>
      </SectionCard>
      <SectionCard title={t('assets:run.past')}>
        <PlainTable<DepreciationRunView>
          tableId="assets.runs"
          rows={runs.data?.data ?? []}
          loading={runs.isLoading}
          emptyTitle={t('assets:run.nonePast')}
          columns={[
            col('to', t('assets:run.to'), (r) => formatDate(r.toDate), { kind: 'date', mobile: 'title' }),
            col('assets', t('assets:run.assets'), (r) => String(r.assetCount), { kind: 'number' }),
            col('total', t('assets:run.total'), (r) => formatMoney(r.total), { kind: 'money' }),
            col('status', t('assets:field.status'), (r) => <StatusChip tone={r.status === 'posted' ? 'success' : 'neutral'}>{t(`assets:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
            col('voucher', t('common:record.viewVoucher'), (r) => <VoucherLink id={r.voucherId} />),
            col('undo', t('common:record.actions'), (r) =>
              r.canUndo ? (
                <Can permission="fixedassets.delete">
                  <Button size="sm" variant="secondary" onClick={() => setUndoing(r)}>
                    {t('assets:run.undo')}
                  </Button>
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('assets:run.confirmTitle', { amount: formatMoney(due?.total ?? '0') })}
        description={t('assets:run.confirmBody', { count: due?.rows.length ?? 0, date: formatDate(to) })}
        confirmLabel={t('assets:run.post')}
        onConfirm={async () => {
          setError(null);
          try {
            await post.mutateAsync({ to, narration: null });
            toast({ tone: 'success', title: t('assets:run.posted') });
          } catch (e) {
            setError(translateApiError(e));
          }
          setConfirming(false);
        }}
      />
      <ReasonDialog
        open={undoing !== null}
        onOpenChange={(o) => (o ? undefined : setUndoing(null))}
        title={t('assets:run.undoTitle')}
        description={t('assets:run.undoBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('assets:run.undo')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          if (!undoing) return;
          await undo.mutateAsync({ id: undoing.id, reason, version: undoing.version });
          toast({ tone: 'success', title: t('assets:run.undone') });
          setUndoing(null);
        }}
      />
    </div>
  );
}
