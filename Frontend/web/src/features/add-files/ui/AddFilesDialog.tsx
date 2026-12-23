import { FILE_NOTE_MAX } from '@books/shared';
import type { FileStoreFolder } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { FilePicker } from './FilePicker.js';
import { useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { uploadFiles } from '../../../shared/api/files.js';
import { translateApiError, useFilesTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, toast } from '../../../shared/ui/index.js';

export interface AddFilesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folders this person may add to, from the server. */
  folders: readonly FileStoreFolder[];
  /** The folder open on the page, preselected. */
  initialFolder?: FileStoreFolder | undefined;
  onAdded: (folder: FileStoreFolder) => void;
}

/** Pick or drop papers, choose a folder, save. The server's answer decides. */
export function AddFilesDialog({ open, onOpenChange, folders, initialFolder, onAdded }: AddFilesDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  const [files, setFiles] = useState<File[]>([]);
  const [folder, setFolder] = useState<FileStoreFolder | null>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [folderMissing, setFolderMissing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setFolder(initialFolder ?? null);
    setNote('');
    setProblem(null);
    setFolderMissing(false);
  }, [open, initialFolder]);

  const save = useMutation({ mutationFn: uploadFiles });
  const busy = save.isPending;

  async function submit() {
    setFolderMissing(folder === null);
    if (folder === null || files.length === 0) return;
    setProblem(null);
    try {
      await save.mutateAsync({ folder, note, files });
    } catch (e) {
      setProblem(translateApiError(e));
      return;
    }
    toast({
      tone: 'success',
      title: t('files:add.done', { count: files.length }),
    });
    await invalidate();
    onAdded(folder);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('files:add.title')}</DialogTitle>
          <DialogDescription>{t('files:add.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FilePicker files={files} onChange={setFiles} onProblem={setProblem} disabled={busy} />
          <FormField label={t('files:field.folder')} required {...(folderMissing && folder === null ? { error: t('files:field.folderMissing') } : {})}>
            <Select
              value={folder ?? ''}
              placeholder={t('files:field.folderPlaceholder')}
              options={folders.map((f) => ({
                value: f,
                label: t(`files:folder.${f}`),
              }))}
              disabled={busy}
              onValueChange={(v) => setFolder(v as FileStoreFolder)}
            />
          </FormField>
          <FormField label={t('files:field.note')} hint={t('files:field.noteHint')}>
            <Input value={note} maxLength={FILE_NOTE_MAX} disabled={busy} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          {problem ? <Alert tone="danger" title={problem} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('files:cancel')}
          </Button>
          <Button type="button" loading={busy} disabled={files.length === 0} onClick={() => void submit()}>
            {t('files:add.save', { count: files.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
