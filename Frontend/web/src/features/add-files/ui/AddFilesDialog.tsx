import { FILES_PER_UPLOAD, FILE_MAX_BYTES, FILE_NOTE_MAX, FILE_TYPES } from '@books/shared';
import type { FileStoreFolder } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { FileTypeIcon, useInvalidateCompanyFiles } from '../../../entities/company-file/index.js';
import { uploadFiles } from '../../../shared/api/files.js';
import { translateApiError, useFilesTranslation } from '../../../shared/i18n/index.js';
import { splitFileSize } from '../../../shared/lib/file-size.js';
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

export interface AddFilesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The folders this person may add to, from the server. */
  folders: readonly FileStoreFolder[];
  /** The folder open on the page, preselected. */
  initialFolder?: FileStoreFolder | undefined;
  onAdded: (folder: FileStoreFolder) => void;
}

const MAX_MB = FILE_MAX_BYTES / (1024 * 1024);

/** Pick or drop papers, choose a folder, save. Type, size and count are checked here first; the server's answer decides. */
export function AddFilesDialog({ open, onOpenChange, folders, initialFolder, onAdded }: AddFilesDialogProps) {
  const { t } = useFilesTranslation();
  const invalidate = useInvalidateCompanyFiles();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [folder, setFolder] = useState<FileStoreFolder | null>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [folderMissing, setFolderMissing] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setFolder(initialFolder ?? null);
    setNote('');
    setProblem(null);
    setFolderMissing(false);
    setDragging(false);
  }, [open, initialFolder]);

  const save = useMutation({ mutationFn: uploadFiles });
  const busy = save.isPending;

  function add(picked: File[]) {
    let trouble: string | null = null;
    const next = [...files];
    for (const file of picked) {
      const dot = file.name.lastIndexOf('.');
      const ext = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
      if (!(FILE_TYPES.extensions as readonly string[]).includes(ext)) trouble = t('files:add.fileType', { name: file.name });
      else if (file.size > FILE_MAX_BYTES) trouble = t('files:add.fileTooLarge', { name: file.name, max: MAX_MB });
      else if (file.size === 0) trouble = t('files:add.fileEmpty', { name: file.name });
      else if (next.some((f) => f.name === file.name && f.size === file.size)) continue;
      else if (next.length >= FILES_PER_UPLOAD) {
        trouble = t('files:add.fileCount', { max: FILES_PER_UPLOAD });
        break;
      } else next.push(file);
    }
    setProblem(trouble);
    setFiles(next);
  }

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
    toast({ tone: 'success', title: t('files:add.done', { count: files.length }) });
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
          <div
            className={`flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center ${dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted'}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!busy) add([...e.dataTransfer.files]);
            }}
          >
            <UploadCloud aria-hidden="true" className="h-5 w-5 text-text-muted" />
            <span className="text-sm text-text">{t('files:add.drop')}</span>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              accept={FILE_TYPES.extensions.join(',')}
              data-testid="add-files-input"
              onChange={(e) => {
                add([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
              {t('files:add.choose')}
            </Button>
            <span className="text-xs text-text-muted">{t('files:add.hint', { max: MAX_MB, count: FILES_PER_UPLOAD })}</span>
          </div>
          {files.length > 0 ? (
            <ul className="flex flex-col gap-1.5" aria-label={t('files:add.chosen')}>
              {files.map((file) => {
                const size = splitFileSize(file.size);
                return (
                  <li key={`${file.name}-${file.size}`} className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm">
                    <FileTypeIcon contentType={file.type} />
                    <span className="min-w-0 flex-1 truncate font-medium text-text">{file.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-text-muted">{t(`files:size.${size.unit}`, { value: size.value })}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFiles(files.filter((f) => f !== file))}
                      aria-label={t('files:add.takeOut', { name: file.name })}
                      className="rounded-sm p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <FormField label={t('files:field.folder')} required {...(folderMissing && folder === null ? { error: t('files:field.folderMissing') } : {})}>
            <Select
              value={folder ?? ''}
              placeholder={t('files:field.folderPlaceholder')}
              options={folders.map((f) => ({ value: f, label: t(`files:folder.${f}`) }))}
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
