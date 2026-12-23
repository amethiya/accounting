import type { FileView } from '@books/shared';

import { useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { removeFile } from '../../../shared/api/files.js';
import { translateApiError, useFilesTranslation } from '../../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface RemoveFileDialogProps {
  file: FileView | null;
  onOpenChange: (open: boolean) => void;
}

export function RemoveFileDialog({ file, onOpenChange }: RemoveFileDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  return (
    <ConfirmDialog
      open={file !== null}
      onOpenChange={onOpenChange}
      tone="danger"
      title={t('files:remove.title')}
      description={t('files:remove.description', { name: file?.fileName ?? '' })}
      confirmLabel={t('files:remove.confirm')}
      cancelLabel={t('files:cancel')}
      onConfirm={async () => {
        if (!file) return;
        try {
          await removeFile(file.id);
        } catch (e) {
          toast({ tone: 'danger', title: translateApiError(e) });
          await invalidate();
          throw e;
        }
        toast({ tone: 'success', title: t('files:remove.done') });
        await invalidate();
      }}
    />
  );
}
