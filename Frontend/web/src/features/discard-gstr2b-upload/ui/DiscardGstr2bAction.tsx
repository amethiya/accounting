import type { Gst2bUploadView } from '@books/shared';
import { useState } from 'react';

import { useDiscardGst2bUpload } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardGstr2bActionProps {
  upload: Gst2bUploadView;
  /** True when discarding the active upload makes the previous version active again (the history list knows). */
  reactivatesPrevious: boolean;
}

/** "Discard" (`gst.delete`): not for an already discarded upload. Decisions are kept, they belong to the entry, not the file (T-1906 D5). */
export function DiscardGstr2bAction({ upload, reactivatesPrevious }: DiscardGstr2bActionProps) {
  const { t } = useGstTranslation();
  const canDelete = usePermission('gst.delete');
  const [open, setOpen] = useState(false);
  const discard = useDiscardGst2bUpload();
  if (!canDelete || upload.discardedAt !== null) return null;

  async function confirm() {
    try {
      await discard.mutateAsync(upload.id);
      toast({ tone: 'success', title: upload.isActive && reactivatesPrevious ? t('gst:itc.history.discardedReactivated') : t('gst:itc.history.discarded') });
      setOpen(false);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t('gst:itc.history.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('gst:itc.history.confirmTitle')}
        description={t('gst:itc.history.confirmBody', { name: upload.fileName })}
        confirmLabel={t('gst:itc.history.discard')}
        pending={discard.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
