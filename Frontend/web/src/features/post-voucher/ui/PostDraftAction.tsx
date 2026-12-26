import type { VoucherDetailView } from '@books/shared';
import { useState } from 'react';

import { PostVoucherDialog } from './PostVoucherDialog.js';
import { usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { fetchVoucherPdf } from '../../../shared/api/printing.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { usePostDraft } from '../model/usePostDraft.js';

export interface PostDraftActionProps {
  voucher: VoucherDetailView;
  onPosted: () => void;
  /** Called when the server says the voucher moved on (version conflict), so the page can reload it. */
  onStale: () => void;
}

/** "Post" on a draft (`accounting.approve`): a confirmation, then the post call. */
export function PostDraftAction({ voucher, onPosted, onStale }: PostDraftActionProps) {
  const { t } = useAccountingTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostDraft();
  const printAfterSave = usePrintAfterSave('manual_voucher', 'accounting.print');

  async function confirm() {
    try {
      await mutation.mutateAsync({ id: voucher.id, expectedVersion: voucher.version });
      toast({ tone: 'success', title: t('accounting:post.toast') });
      printAfterSave(() => fetchVoucherPdf(voucher.id));
      onPosted();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    }
  }

  return (
    <Can permission="accounting.approve">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('accounting:viewer.action.post')}
      </Button>
      <PostVoucherDialog
        open={open}
        onOpenChange={setOpen}
        type={voucher.type}
        date={voucher.date}
        total={voucher.amount}
        onConfirm={confirm}
      />
    </Can>
  );
}
