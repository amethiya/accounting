import { useMutation } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useInvalidatePurchase } from '../../../entities/purchase-document/index.js';
import { deletePurchaseAttachment } from '../../../shared/api/purchase.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSession } from '../../../shared/hooks/useSession.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DeletePurchaseAttachmentProps {
  documentId: string;
  companyId?: string | undefined;
  attachment: { id: string; fileName: string; uploadedBy: { id: string } };
  /** Attachments are evidence: removable only while the document is a draft (T-1406 D4). */
  documentStatus: string;
  onDeleted?: (() => void) | undefined;
}

/**
 * "Remove" for one attachment: only on a draft, and only for its uploader or a `purchase.approve` holder who also holds
 * `purchase.edit`. Fail-closed: anything unknown hides it. The server decides again.
 */
export function DeletePurchaseAttachment({ documentId, companyId, attachment, documentStatus, onDeleted }: DeletePurchaseAttachmentProps) {
  const { t } = usePurchaseTranslation();
  const { user } = useSession();
  const canEdit = usePermission('purchase.edit');
  const canApprove = usePermission('purchase.approve');
  const invalidate = useInvalidatePurchase(companyId);
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => deletePurchaseAttachment(documentId, attachment.id, companyId) });

  const own = user !== null && user.id === attachment.uploadedBy.id;
  if (documentStatus !== 'draft' || !canEdit || !(own || canApprove)) return null;

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('purchase:attachments.delete.done') });
      onDeleted?.();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      throw error;
    } finally {
      void invalidate();
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={t('purchase:attachments.delete.aria', { name: attachment.fileName })}>
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        <span className="sr-only sm:not-sr-only">{t('purchase:attachments.delete.action')}</span>
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('purchase:attachments.delete.title')}
        description={t('purchase:attachments.delete.body', { name: attachment.fileName })}
        confirmLabel={t('purchase:attachments.delete.confirm')}
        onConfirm={confirm}
      />
    </>
  );
}
