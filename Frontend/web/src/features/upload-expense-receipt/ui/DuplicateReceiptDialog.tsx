import { Link } from 'react-router-dom';

import { RECEIPTS_PATH } from '../../../entities/expense-receipt/index.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';
import type { DuplicateReceipt } from '../model/useUploadReceipt.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** "This receipt was already uploaded by {name} on {date}" with one Open it link to the earlier receipt or its expense (T-1512 D7, T-4211 D3). */
export function DuplicateReceiptDialog({ duplicate, onClose }: { duplicate: DuplicateReceipt | null; onClose: () => void }) {
  const { t } = useExpensesTranslation();
  // Open it: the expense when the earlier receipt is used by one, otherwise the receipt itself in the inbox (T-4211 D3).
  const target = duplicate?.expenseId
    ? { to: `/expenses/${duplicate.expenseId}`, label: duplicate.expenseNumber ?? t('expenses:list.draft') }
    : duplicate?.receiptId
      ? { to: `${RECEIPTS_PATH}?linked=all&focus=${encodeURIComponent(duplicate.receiptId)}`, label: null }
      : null;
  return (
    <Dialog open={duplicate !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('expenses:receipts.duplicate.title')}</DialogTitle>
          <DialogDescription>
            {duplicate?.uploadedByName && duplicate.uploadedAt
              ? t('expenses:receipts.duplicate.byUploader', { name: duplicate.uploadedByName, date: formatDate(duplicate.uploadedAt) })
              : t('expenses:receipts.duplicate.body')}
          </DialogDescription>
        </DialogHeader>
        {target ? (
          <p className="text-sm" data-testid="duplicate-links">
            <Link to={target.to} className={LINK_CLASS} onClick={onClose}>
              {t('expenses:receipts.duplicate.openIt')}
            </Link>
            {target.label ? <span className="text-text-muted"> · {target.label}</span> : null}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t('common:actions.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
