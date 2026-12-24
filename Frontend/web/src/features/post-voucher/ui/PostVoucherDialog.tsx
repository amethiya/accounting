import type { VoucherType } from '@books/shared';

import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { ConfirmDialog } from '../../../shared/ui/index.js';

export interface PostVoucherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: VoucherType;
  /** ISO date of the entry. */
  date: string;
  /** Total of the debits, a decimal string. */
  total: string;
  /** Does the posting. Handle failures inside (banner); resolving closes the dialog. */
  onConfirm: () => Promise<void>;
}

/**
 * The one confirmation before an entry reaches the books (HANDOFF §9.4, T-0805 D5). Its confirm
 * button is the only thing that calls the API with `post: true` or the post endpoint.
 */
export function PostVoucherDialog({ open, onOpenChange, type, date, total, onConfirm }: PostVoucherDialogProps) {
  const { t } = useAccountingTranslation();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('accounting:post.title')}
      description={
        <span className="flex flex-col gap-3">
          <span className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-text">
            <span className="text-text-muted">{t('accounting:post.type')}</span>
            <span className="font-medium">{enumLabel(t, 'voucherType', type)}</span>
            <span className="text-text-muted">{t('accounting:post.date')}</span>
            <span className="font-medium tabular-nums">{formatDate(date)}</span>
            <span className="text-text-muted">{t('accounting:post.total')}</span>
            <span className="font-medium tabular-nums">{formatMoney(total)}</span>
          </span>
          <span>{t('accounting:post.warning')}</span>
        </span>
      }
      confirmLabel={t('accounting:post.confirm')}
      onConfirm={onConfirm}
    />
  );
}
