import { PORTAL_FILES_PER_UPLOAD, PORTAL_UPLOAD_MAX_BYTES, PORTAL_UPLOAD_TYPES } from '@books/shared';
import { Camera, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { FileTypeIcon } from '../../entities/company-file/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { splitFileSize } from '../../shared/lib/file-size.js';
import { Button, cn } from '../../shared/ui/index.js';

const MAX_MB = PORTAL_UPLOAD_MAX_BYTES / (1024 * 1024);
const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

interface PapersPickerProps {
  value: File[];
  onChange: (next: File[]) => void;
  /** Wired by the form. */
  id?: string;
}

/** Pick, drop or photograph papers. A file of the wrong type or size is left out, and the reason for each is shown. */
export function PapersPicker({ value: files, onChange, ...wiring }: PapersPickerProps) {
  const { t } = useAppTranslation(['portal', 'files']);
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  function add(picked: File[]) {
    const trouble: string[] = [];
    const next = [...files];
    for (const file of picked) {
      const dot = file.name.lastIndexOf('.');
      const ext = dot < 0 ? '' : file.name.slice(dot).toLowerCase();
      if (!(PORTAL_UPLOAD_TYPES.extensions as readonly string[]).includes(ext)) trouble.push(t('portal:send.fileType', { name: file.name }));
      else if (file.size > PORTAL_UPLOAD_MAX_BYTES) trouble.push(t('portal:send.fileTooLarge', { name: file.name, max: MAX_MB }));
      else if (file.size === 0) trouble.push(t('portal:send.fileEmpty', { name: file.name }));
      else if (next.some((f) => same(f, file))) continue;
      else if (next.length >= PORTAL_FILES_PER_UPLOAD) {
        trouble.push(t('portal:send.fileCount', { max: PORTAL_FILES_PER_UPLOAD }));
        break;
      } else next.push(file);
    }
    setProblems(trouble);
    onChange(next);
  }

  const onPicked = (e: ChangeEvent<HTMLInputElement>) => {
    add([...(e.target.files ?? [])]);
    e.target.value = '';
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn('flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center', dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted')}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add([...e.dataTransfer.files]);
        }}
      >
        <UploadCloud aria-hidden="true" className="h-6 w-6 text-text-muted" />
        <span className="hidden text-sm text-text sm:inline">{t('portal:send.drop')}</span>
        <input ref={pickRef} type="file" multiple hidden accept={PORTAL_UPLOAD_TYPES.extensions.join(',')} aria-label={t('portal:send.choose')} onChange={onPicked} />
        <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" aria-label={t('portal:send.camera')} onChange={onPicked} />
        <div className="flex flex-wrap justify-center gap-2">
          <Button {...wiring} type="button" variant="outline" onClick={() => pickRef.current?.click()}>
            {t('portal:send.choose')}
          </Button>
          <Button type="button" variant="outline" className="sm:hidden" onClick={() => cameraRef.current?.click()}>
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
                 
                  onClick={() => onChange(files.filter((f) => f !== file))}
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
      {problems.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-danger">
          {problems.map((problem) => (
            <li key={problem} className="break-words">
              {problem}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
