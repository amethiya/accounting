import { FILE_NOTE_MAX } from '@books/shared';
import type { FileStoreFolder } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { FilesPicker } from './FilesPicker.js';
import { useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { uploadFiles } from '../../../shared/api/files.js';
import { useFilesTranslation } from '../../../shared/i18n/index.js';
import { FormDialog, toast } from '../../../shared/ui/index.js';

export interface AddFilesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folders this person may add to, from the server. */
  folders: readonly FileStoreFolder[];
  /** The folder open on the page, preselected. */
  initialFolder?: FileStoreFolder | undefined;
  onAdded: (folder: FileStoreFolder) => void;
}

/** Pick or drop papers, choose a folder, save. Type, size and count are checked here first; the server's answer decides. */
export function AddFilesDialog({ open, onOpenChange, folders, initialFolder, onAdded }: AddFilesDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  const save = useMutation({ mutationFn: uploadFiles });

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('files:add.title')}
      description={t('files:add.description')}
      submitLabel={({ files }) => t('files:add.save', { count: files.length })}
      initialValues={{ files: [] as File[], folder: (initialFolder ?? '') as FileStoreFolder | '', note: '' }}
      onSubmit={async (_, { values: { files, folder, note } }) => {
        if (folder === '') return;
        await save.mutateAsync({ folder, note, files });
        toast({ tone: 'success', title: t('files:add.done', { count: files.length }) });
        await invalidate();
        onAdded(folder);
        onOpenChange(false);
      }}
      fields={[
        { name: 'files', type: 'custom', label: t('files:add.chosen'), required: true, render: ({ value, onChange }) => <FilesPicker value={value as File[]} onChange={onChange} /> },
        {
          name: 'folder',
          type: 'select',
          label: t('files:field.folder'),
          placeholder: t('files:field.folderPlaceholder'),
          required: t('files:field.folderMissing'),
          options: folders.map((f) => ({ value: f, label: t(`files:folder.${f}`) })),
        },
        { name: 'note', type: 'text', label: t('files:field.note'), hint: t('files:field.noteHint'), validation: { maxLength: FILE_NOTE_MAX } },
      ]}
    />
  );
}
