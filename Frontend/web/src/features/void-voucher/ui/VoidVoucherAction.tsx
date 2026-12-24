import type { VoucherDetailView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { voidVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidVoucherActionProps {
  voucher: VoucherDetailView;
  onVoided: () => void;
}

/** "Void" (`accounting.delete`): a posted voucher is cancelled with a written reason; the entry stays in the books as voided. */
export function VoidVoucherAction({ voucher, onVoided }: VoidVoucherActionProps) {
  const { t } = useAccountingTranslation();
  const invalidate = useInvalidateAccounting();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: (reason: string) => voidVoucher(voucher.id, { expectedVersion: voucher.version, reason }),
  });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t('accounting:void.toast') });
    onVoided();
  }

  return (
    <Can permission="accounting.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('accounting:viewer.action.void')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('accounting:void.title')}
        description={t('accounting:void.body')}
        reasonLabel={t('accounting:void.reason')}
        confirmLabel={t('accounting:void.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      >
        <ul className="flex list-disc flex-col gap-1 rounded-md bg-danger-subtle py-3 pl-8 pr-4 text-sm text-text" aria-label={t('accounting:void.consequences')}>
          <li>{t('accounting:void.consequence1')}</li>
          <li>{t('accounting:void.consequence2')}</li>
          <li>{t('accounting:void.consequence3')}</li>
        </ul>
      </ReasonDialog>
    </Can>
  );
}
