import type { GoodsReceiptDetail } from '@books/shared';
import { Link, useParams } from 'react-router-dom';

import { getGoodsReceipt, voidGoodsReceipt } from '../../shared/api/procurement.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Can, DescriptionList, FreeGoods, LotList, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatusChip, col } from '../../shared/ui/index.js';

/** `/procurement/receipts/:id`. */
export function GoodsReceiptPage() {
  const { t } = useProcurementTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['procurement', 'receipt', id], (signal) => getGoodsReceipt(id, signal));
  const undo = useModuleMutation((body: Parameters<typeof voidGoodsReceipt>[1]) => voidGoodsReceipt(id, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:tab.receipts')} />;
  const r = query.data;
  if (!r) return <PageSkeleton variant="detail" />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/procurement/receipts">{t('procurement:receipt.back')}</BackLink>
      <SectionCard
        title={r.code}
        description={r.supplier.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={r.status === 'posted' ? 'success' : 'neutral'}>{t(`procurement:receipt.${r.status}`)}</StatusChip>
            {r.status === 'posted' ? (
              <Can permission="procurement.delete">
                <ReasonAction label={t('procurement:receipt.undo')} body={t('procurement:receipt.undoBody')} onSubmit={(reason) => undo.mutateAsync({ reason, version: r.version })} />
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('procurement:field.date'), value: formatDate(r.date) },
            {
              label: t('procurement:field.order'),
              value: (
                <Link className="text-primary hover:underline" to={`/procurement/receive/${r.order.id}`}>
                  {r.order.number}
                </Link>
              ),
            },
            ...(r.deliveryNote ? [{ label: t('procurement:field.deliveryNote'), value: r.deliveryNote }] : []),
            ...(r.godown ? [{ label: t('procurement:field.godown'), value: r.godown.name }] : []),
            ...(r.notes ? [{ label: t('procurement:field.notes'), value: r.notes }] : []),
            ...(r.voidReason ? [{ label: t('common:record.reason'), value: r.voidReason }] : []),
          ]}
        />
        <PlainTable<GoodsReceiptDetail['lines'][number]>
          tableId="procurement.receipt.lines"
          rows={r.lines}
          emptyTitle=""
          columns={[
            col('item', t('common:record.item'), (l) => (
              <>
                {l.item.name}
                <LotList lots={l.lots} />
              </>
            ), { mobile: 'title' }),
            col('received', t('procurement:field.arrived'), (l) => <>{`${formatQuantity(l.received)} ${l.unit}`}<FreeGoods line={{ freeQuantity: l.free }} /></>, { kind: 'number' }),
            col('rejected', t('procurement:field.rejected'), (l) => formatQuantity(l.rejected), { kind: 'number' }),
            col('reason', t('procurement:field.reason'), (l) => l.reason ?? '—'),
          ]}
        />
      </SectionCard>
    </div>
  );
}
