import type { StatementUploadResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { discardStatementUpload } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardUploadActionProps {
  upload: StatementUploadResponse;
  onDiscarded: () => void;
}

const DISCARDABLE = new Set(['parsed', 'failed', 'needs_mapping']);

/** "Discard" (`statement.delete`): only for a parsed, failed or needs-mapping upload, behind a danger confirmation. */
export function DiscardUploadAction({ upload, onDiscarded }: DiscardUploadActionProps) {
  const { t } = useStatementTranslation();
  const canDelete = usePermission('statement.delete');
  const invalidate = useInvalidateStatement();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardStatementUpload(upload.id) });

  if (!canDelete || !DISCARDABLE.has(upload.status)) {
    return null;
  }

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('statement:upload.discard.toast') });
      onDiscarded();
    } catch (error) {
      // e.g. 409 "remove its transactions from their parties first": the reason is translated, with its count.
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      void invalidate();
    }
  }

  return (
    <>
      <Button type="button" variant="danger" onClick={() => setOpen(true)}>
        {t('common:actions.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('statement:upload.discard.confirmTitle')}
        description={t('statement:upload.discard.confirmBody', { count: upload.rowCount, n: formatCount(upload.rowCount) })}
        confirmLabel={t('common:actions.discard')}
        onConfirm={confirm}
      />
    </>
  );
}
