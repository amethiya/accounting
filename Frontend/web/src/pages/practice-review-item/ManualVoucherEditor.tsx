import type { ReviewItemSummaryView, VoucherWriteView } from '@books/shared';
import { useState } from 'react';

import { useVoucher } from '../../entities/voucher/index.js';
import { useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Skeleton } from '../../shared/ui/index.js';
import { VoucherEntry } from '../../widgets/voucher-entry/index.js';

export interface ReviewEditorProps {
  item: ReviewItemSummaryView;
  /** The client the document belongs to: every call of the editor goes to it. */
  companyId: string;
  /** The reviewer's correction was saved (a new version exists); the screen reloads and shows the diff. */
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * Reviewer mode of the voucher entry form (T-1102 D6): loads the client's voucher, lets the
 * accountant correct it, and saves through the ordinary voucher update with the client's
 * `X-Company-Id`. There is no "Save and post": approving is a separate, confirmed step.
 */
export function ManualVoucherEditor({ item, companyId, onSaved, onCancel }: ReviewEditorProps) {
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
