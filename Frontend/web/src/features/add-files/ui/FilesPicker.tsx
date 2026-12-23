import { FILES_PER_UPLOAD, FILE_MAX_BYTES, FILE_TYPES } from '@books/shared';
import { UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';

import { FileTypeIcon } from '../../../entities/company-file/index.js';
import { useFilesTranslation } from '../../../shared/i18n/index.js';
import { splitFileSize } from '../../../shared/lib/file-size.js';
import { Button } from '../../../shared/ui/index.js';

const MAX_MB = FILE_MAX_BYTES / (1024 * 1024);

interface FilesPickerProps {
  value: File[];
  onChange: (next: File[]) => void;
  /** Wired by the form. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Pick or drop papers. A file of the wrong type or size is left out, and the reason is shown under the list. */
export function FilesPicker({ value: files, onChange, ...wiring }: FilesPickerProps) {
  const { t } = useFilesTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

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
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className={`flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center ${dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted'}`}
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
        <Button {...wiring} type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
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
                      onClick={() => onChange(files.filter((f) => f !== file))}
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
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
