import { FILE_NAME_MAX, FILE_NOTE_MAX } from '@books/shared';
import type { FileStoreFolder, FileView, UpdateFileBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { updateFile } from '../../../shared/api/files.js';
import { translateApiError, useFilesTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  toast,
} from '../../../shared/ui/index.js';

export interface EditFileDialogProps {
  file: FileView | null;
  folders: readonly FileStoreFolder[];
  onOpenChange: (open: boolean) => void;
}

/** Rename a paper, move it to another folder or change its note. Only what changed is sent. */
export function EditFileDialog({ file, folders, onOpenChange }: EditFileDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  const [name, setName] = useState('');
  const [folder, setFolder] = useState<FileStoreFolder>('other');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    setName(file.fileName);
    setFolder(file.folder as FileStoreFolder);
    setNote(file.note ?? '');
    setError(null);
  }, [file]);

  const save = useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateFileBody }) => updateFile(id, body) });
  const busy = save.isPending;

  async function submit() {
    if (!file || name.trim() === '') return;
    const body: UpdateFileBody = {
      ...(name.trim() !== file.fileName ? { fileName: name.trim() } : {}),
      ...(folder !== file.folder ? { folder } : {}),
      ...(note.trim() !== (file.note ?? '') ? { note: note.trim() || null } : {}),
    };
    if (Object.keys(body).length > 0) {
      setError(null);
      try {
        await save.mutateAsync({ id: file.id, body });
      } catch (e) {
        setError(translateApiError(e));
        return;
      }
      toast({ tone: 'success', title: t('files:edit.done') });
      await invalidate();
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={file !== null} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('files:edit.title')}</DialogTitle>
          <DialogDescription>{t('files:edit.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('files:field.name')} required {...(name.trim() === '' ? { error: t('files:field.nameMissing') } : {})}>
            <Input value={name} maxLength={FILE_NAME_MAX} disabled={busy} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('files:field.folder')}>
            <Select value={folder} options={folders.map((f) => ({ value: f, label: t(`files:folder.${f}`) }))} disabled={busy} onValueChange={(v) => setFolder(v as FileStoreFolder)} />
          </FormField>
          <FormField label={t('files:field.note')} hint={t('files:field.noteHint')}>
            <Input value={note} maxLength={FILE_NOTE_MAX} disabled={busy} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('files:cancel')}
          </Button>
          <Button type="button" loading={busy} disabled={name.trim() === ''} onClick={() => void submit()}>
            {t('files:edit.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
