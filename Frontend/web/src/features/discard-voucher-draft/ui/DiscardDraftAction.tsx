import type { VoucherDetailView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { discardDraftVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardDraftActionProps {
  voucher: VoucherDetailView;
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`accounting.edit`): drops an unposted draft behind a danger confirmation. */
export function DiscardDraftAction({ voucher, onDiscarded, onStale }: DiscardDraftActionProps) {
  const { t } = useAccountingTranslation();
  const invalidate = useInvalidateAccounting();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardDraftVoucher(voucher.id, voucher.version) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('accounting:discard.toast') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="accounting.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('accounting:viewer.action.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('accounting:discard.title')}
        description={t('accounting:discard.body')}
        confirmLabel={t('accounting:discard.confirm')}
        onConfirm={confirm}
      />
    </Can>
  );
}
