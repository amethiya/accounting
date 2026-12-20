import { useNavigate } from 'react-router-dom';

import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { toast } from '../../../shared/ui/index.js';

/** Toasts for a created draft (with Open draft, and the books-check warning) or a refusal (a draft of this kind already exists: Open it). */
export function useVoucherOutcome(kind: 'setoff' | 'payment') {
  const { t } = useGstTranslation();
  const navigate = useNavigate();
  const open = (voucherId: string) => () => void navigate(`/accounting/vouchers/${voucherId}`);

  return {
    created(voucherId: string, warnings: readonly string[]) {
      const differs = warnings.includes('books_check_difference');
      toast({
        tone: differs ? 'warning' : 'success',
        title: t(kind === 'setoff' ? 'gst:vouchers.setoff.created' : 'gst:vouchers.payment.created'),
        description: differs ? t('gst:vouchers.booksDifference') : t('gst:vouchers.reviewHint'),
        action: { label: t('gst:vouchers.openDraft'), onClick: open(voucherId) },
      });
    },
    /** Returns true when the failure was "already exists" (handled with a toast), so the caller can close the dialog. */
    failed(error: unknown): boolean {
      if (error instanceof ApiError && error.reason === 'GST_SETOFF_EXISTS') {
        const id = error.params?.['voucherId'];
        toast({
          tone: 'info',
          title: t(kind === 'setoff' ? 'gst:vouchers.setoff.exists' : 'gst:vouchers.payment.exists'),
          ...(typeof id === 'string' ? { action: { label: t('gst:vouchers.open'), onClick: open(id) } } : {}),
        });
        return true;
      }
      toast({ tone: 'danger', title: t('gst:vouchers.failed'), description: translateApiError(error) });
      return false;
    },
  };
}
