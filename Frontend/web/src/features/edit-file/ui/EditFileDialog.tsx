import { FILE_NAME_MAX, FILE_NOTE_MAX } from '@books/shared';
import type { FileStoreFolder, FileView, UpdateFileBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { updateFile } from '../../../shared/api/files.js';
import { useFilesTranslation } from '../../../shared/i18n/index.js';
import { FormDialog, toast } from '../../../shared/ui/index.js';

export interface EditFileDialogProps {
  file: FileView | null;
  folders: readonly FileStoreFolder[];
  onOpenChange: (open: boolean) => void;
}

/** Rename a paper, move it to another folder or change its note. Only what changed is sent. */
export function EditFileDialog({ file, folders, onOpenChange }: EditFileDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  const save = useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateFileBody }) => updateFile(id, body) });
  if (!file) return null;

  return (
    <FormDialog
      onClose={() => onOpenChange(false)}
      title={t('files:edit.title')}
      description={t('files:edit.description')}
      submitLabel={t('files:edit.save')}
      initialValues={{ fileName: file.fileName, folder: file.folder as FileStoreFolder, note: file.note ?? '' }}
      onSubmit={async (_, { values, changed }) => {
        const body: UpdateFileBody = {
          ...(changed.includes('fileName') ? { fileName: values.fileName.trim() } : {}),
          ...(changed.includes('folder') ? { folder: values.folder } : {}),
          ...(changed.includes('note') ? { note: values.note.trim() || null } : {}),
        };
        if (changed.length > 0) {
          await save.mutateAsync({ id: file.id, body });
          toast({ tone: 'success', title: t('files:edit.done') });
          await invalidate();
        }
        onOpenChange(false);
      }}
      fields={[
        { name: 'fileName', type: 'text', label: t('files:field.name'), required: t('files:field.nameMissing'), validation: { maxLength: FILE_NAME_MAX } },
        { name: 'folder', type: 'select', label: t('files:field.folder'), options: folders.map((f) => ({ value: f, label: t(`files:folder.${f}`) })) },
        { name: 'note', type: 'text', label: t('files:field.note'), hint: t('files:field.noteHint'), validation: { maxLength: FILE_NOTE_MAX } },
      ]}
    />
  );
}
