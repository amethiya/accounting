import { PORTAL_FILES_PER_UPLOAD, PORTAL_NOTE_MAX, PORTAL_UPLOAD_KINDS, PORTAL_UPLOAD_MAX_BYTES, PORTAL_UPLOAD_TYPES } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Camera, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { FileTypeIcon } from '../../entities/company-file/index.js';
import { PaperKindIcon, recentPeriods, useInvalidatePapers, usePapersCompanyId, usualPeriod } from '../../entities/customer-paper/index.js';
import { sendPapers } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { splitFileSize } from '../../shared/lib/file-size.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, cn, toast } from '../../shared/ui/index.js';

export interface SendPapersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chosen on the page before opening, such as a tap on "Bank statement". */
  kind?: PortalUploadKind | undefined;
  period?: string | undefined;
  /** Null when no accounting firm looks after this company. */
  accountant: string | null;
}

const MAX_MB = PORTAL_UPLOAD_MAX_BYTES / (1024 * 1024);
const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** Pick, drop or photograph papers, say what they are and which month they belong to, send. Checked here first; the server's answer decides. */
export function SendPapersDialog({ open, onOpenChange, kind: initialKind, period: initialPeriod, accountant }: SendPapersDialogProps) {
  const { t, i18n } = useAppTranslation(['portal', 'files', 'common']);
  const companyId = usePapersCompanyId();
  const invalidate = useInvalidatePapers();
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<PortalUploadKind | null>(null);
  const [period, setPeriod] = useState(usualPeriod);
  const [note, setNote] = useState('');
  const [kindMissing, setKindMissing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFiles([]);
    setKind(initialKind ?? null);
    setPeriod(initialPeriod ?? usualPeriod());
    setNote('');
    setKindMissing(false);
    setProblem(null);
    setDragging(false);
  }, [open, initialKind, initialPeriod]);

  const send = useMutation({
    mutationFn: (input: { kind: PortalUploadKind; files: File[] }) => sendPapers(companyId, { kind: input.kind, period, ...(note.trim() ? { note: note.trim() } : {}) }, input.files),
  });
  const busy = send.isPending;

  function add(picked: File[]) {
    let trouble: string | null = null;
    const next = [...files];
    for (const file of picked) {
      const dot = file.name.lastIndexOf('.');
      const ext = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
      if (!(PORTAL_UPLOAD_TYPES.extensions as readonly string[]).includes(ext)) trouble = t('portal:send.fileType', { name: file.name });
      else if (file.size > PORTAL_UPLOAD_MAX_BYTES) trouble = t('portal:send.fileTooLarge', { name: file.name, max: MAX_MB });
      else if (file.size === 0) trouble = t('portal:send.fileEmpty', { name: file.name });
      else if (next.some((f) => same(f, file))) continue;
      else if (next.length >= PORTAL_FILES_PER_UPLOAD) {
        trouble = t('portal:send.fileCount', { max: PORTAL_FILES_PER_UPLOAD });
        break;
      } else next.push(file);
    }
    setProblem(trouble);
    setFiles(next);
  }

  async function submit() {
    setKindMissing(kind === null);
    if (kind === null || files.length === 0) return;
    setProblem(null);
    try {
      const { files: sent, duplicates } = await send.mutateAsync({ kind, files });
      if (sent.length > 0) toast({ tone: 'success', title: t('portal:send.done', { count: sent.length }), ...(duplicates.length > 0 ? { description: t('portal:send.duplicates', { count: duplicates.length }) } : {}) });
      else toast({ tone: 'info', title: t('portal:send.allDuplicates') });
    } catch (e) {
      setProblem(translateApiError(e));
      return;
    }
    void invalidate();
    onOpenChange(false);
  }

  const onPicked = (e: ChangeEvent<HTMLInputElement>) => {
    add([...(e.target.files ?? [])]);
    e.target.value = '';
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[100dvh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('portal:send.title')}</DialogTitle>
          <DialogDescription>{accountant ? t('portal:send.description', { accountant }) : t('portal:send.descriptionNoFirm')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5">
          <fieldset disabled={busy} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-text">{t('portal:send.kindLabel')}</legend>
            <div role="radiogroup" aria-label={t('portal:send.kindLabel')} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {PORTAL_UPLOAD_KINDS.map((value) => (
                <label
                  key={value}
                  className={cn(
                    'relative flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border p-2 text-center text-sm transition-colors last:col-span-2 sm:last:col-span-1',
                    kind === value ? 'border-primary bg-primary-subtle font-medium text-primary' : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
                  )}
                >
                  <input
                    type="radio"
                    name="paper-kind"
                    checked={kind === value}
                    onChange={() => {
                      setKind(value);
                      setKindMissing(false);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <PaperKindIcon kind={value} className="h-5 w-5" />
                  {t(`portal:kind.${value}`)}
                </label>
              ))}
            </div>
            {kindMissing ? <p className="text-sm text-danger">{t('portal:send.kindMissing')}</p> : null}
          </fieldset>

          <FormField label={t('portal:send.monthLabel')} hint={t('portal:send.monthHint')}>
            <Select value={period} disabled={busy} onValueChange={setPeriod} options={recentPeriods().map((p) => ({ value: p, label: formatMonth(p, i18n.language) }))} />
          </FormField>

          <div
            className={cn('flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center', dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted')}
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
            <UploadCloud aria-hidden="true" className="h-6 w-6 text-text-muted" />
            <span className="hidden text-sm text-text sm:inline">{t('portal:send.drop')}</span>
            <input ref={pickRef} type="file" multiple hidden accept={PORTAL_UPLOAD_TYPES.extensions.join(',')} aria-label={t('portal:send.choose')} onChange={onPicked} />
            <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" aria-label={t('portal:send.camera')} onChange={onPicked} />
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => pickRef.current?.click()}>
                {t('portal:send.choose')}
              </Button>
              <Button type="button" variant="outline" className="sm:hidden" disabled={busy} onClick={() => cameraRef.current?.click()}>
                <Camera aria-hidden="true" className="h-4 w-4" />
                {t('portal:send.camera')}
              </Button>
            </div>
            <span className="text-xs text-text-muted">{t('portal:send.hint', { max: MAX_MB, count: PORTAL_FILES_PER_UPLOAD })}</span>
          </div>

          {files.length > 0 ? (
            <ul className="flex flex-col gap-1.5" aria-label={t('portal:send.chosen')}>
              {files.map((file) => {
                const size = splitFileSize(file.size);
                return (
                  <li key={`${file.name}-${file.size}-${file.lastModified}`} className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm">
                    <FileTypeIcon contentType={file.type} />
                    <span className="min-w-0 flex-1 truncate font-medium text-text" title={file.name}>
                      {file.name}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-text-muted">{t(`files:size.${size.unit}`, { value: size.value })}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFiles(files.filter((f) => f !== file))}
                      aria-label={t('portal:send.takeOut', { name: file.name })}
                      className="rounded-sm p-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <FormField label={t('portal:send.noteLabel')} hint={t('portal:send.noteHint')}>
            <Input value={note} maxLength={PORTAL_NOTE_MAX} disabled={busy} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          {problem ? <Alert tone="danger" title={problem} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={busy} disabled={files.length === 0} onClick={() => void submit()}>
            {files.length > 0 ? t('portal:send.submit', { count: files.length }) : t('portal:send.submitNone')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
