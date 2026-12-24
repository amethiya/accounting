import type { ReviewItemSummaryView, VoucherWriteView } from '@books/shared';
import { useState } from 'react';

import { useVoucher } from '../../entities/voucher/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { VoucherEntry } from '../../widgets/voucher-entry/index.js';

export interface ApprovalEditorProps {
  item: ReviewItemSummaryView;
  /** The acting company, from the session's tenant context. */
  companyId: string;
  /** The approver's correction was saved (a new version exists); the screen reloads and shows the diff. */
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * Reviewer mode of the voucher entry form for the company's own approver (T-1103 D2). The same
 * form the practice uses (T-1102 D6), pointed at the acting company. Pages cannot import each
 * other, so this small adapter is repeated here rather than shared sideways.
 */
export function ManualVoucherEditor({ item, companyId, onSaved, onCancel }: ApprovalEditorProps) {
  const { t } = useReviewTranslation();
  const voucher = useVoucher(item.documentId, companyId);
  const [reloads, setReloads] = useState(0);

  if (voucher.error) return <ApiErrorState error={voucher.error} onRetry={() => void voucher.refetch()} what={t('review:reviewScreen.edit.what')} />;
  if (!voucher.data) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  const data = voucher.data;
  return (
    <VoucherEntry
      key={`${data.id}-${reloads}`}
      mode="edit"
      role="reviewer"
      companyId={companyId}
      type={data.type}
      voucher={data}
      onDone={(_result: VoucherWriteView) => onSaved()}
      onCancel={onCancel}
      onReload={() => void voucher.refetch().then(() => setReloads((n) => n + 1))}
    />
  );
}
