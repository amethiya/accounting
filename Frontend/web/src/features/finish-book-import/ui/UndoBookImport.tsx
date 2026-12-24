import type { BookImportView } from '@books/shared';
import { useState } from 'react';

import { useUndoBookImport } from '../../../entities/book-import/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { Button, ReasonDialog } from '../../../shared/ui/index.js';

/** Takes a finished import back out, with a reason (`accounting.delete`). */
export function UndoBookImport({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const canUndo = usePermission('accounting.delete');
  const undo = useUndoBookImport(view.id);
  const [open, setOpen] = useState(false);
  if (!canUndo || view.status !== 'completed') return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('bookImport:undo.action')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={t('bookImport:undo.title')}
        description={t(`bookImport:purpose.${view.purpose}.undoBody`)}
        reasonLabel={t('bookImport:undo.reason')}
        confirmLabel={t('bookImport:undo.action')}
        cancelLabel={t('bookImport:undo.keep')}
        tone="danger"
        onSubmit={async (reason) => {
          await undo.mutateAsync({ expectedVersion: view.version, reason: reason.slice(0, 300) });
        }}
      />
    </>
  );
}
