import type { BookImportView } from '@books/shared';
import { useState } from 'react';

import { useDiscardBookImport } from '../../../entities/book-import/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

/** Drops an import that is not in the books yet, with its files (`imports.edit`). */
export function DiscardBookImport({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const canEdit = usePermission('imports.edit');
  const discard = useDiscardBookImport(view.id);
  const [open, setOpen] = useState(false);
  if (!canEdit || (view.status !== 'ready' && view.status !== 'failed')) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('bookImport:discard.action')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('bookImport:discard.title')}
        description={t('bookImport:discard.body')}
        confirmLabel={t('bookImport:discard.action')}
        cancelLabel={t('bookImport:discard.keep')}
        tone="danger"
        pending={discard.isPending}
        onConfirm={async () => {
          try {
            await discard.mutateAsync(undefined);
            toast({ tone: 'success', title: t('bookImport:discard.toast') });
          } catch (error) {
            toast({ tone: 'danger', title: translateApiError(error) });
          }
          setOpen(false);
        }}
      />
    </>
  );
}
