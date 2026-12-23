import { FileSpreadsheet, FileText, UploadCloud, X } from 'lucide-react';
import { forwardRef, useState } from 'react';
import type { DragEvent } from 'react';

import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB, isPdfFile } from '../../../entities/statement-upload/index.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

export interface FileDropZoneProps {
  name: string;
  file: File | null;
  invalid?: boolean;
  onBlur: () => void;
  /** Called with the chosen or dropped file, or `null` when the user removes it. The schema still validates type and size. */
  onFileChange: (file: File | null) => void;
}

/** "1.4 MB" from a byte count; file sizes are not money, so a plain number is fine here. */
function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The statement drop zone (T-4011 D2): drag a PDF, Excel or CSV file onto it or click to browse.
 * A real `<input type="file">` sits inside the label, so keyboard and screen readers work as before.
 */
export const FileDropZone = forwardRef<HTMLInputElement, FileDropZoneProps>(
  ({ name, file, invalid = false, onBlur, onFileChange }, ref) => {
    const { t } = useStatementTranslation();
    const [dragging, setDragging] = useState(false);

    function onDrop(event: DragEvent<HTMLLabelElement>) {
      event.preventDefault();
      setDragging(false);
      const dropped = event.dataTransfer.files?.[0] ?? null;
      if (dropped) onFileChange(dropped);
    }

    const Icon = file ? (isPdfFile(file) ? FileText : FileSpreadsheet) : UploadCloud;

    return (
      <div className="flex flex-col gap-2">
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
            dragging ? 'border-primary bg-primary-subtle' : invalid ? 'border-danger bg-danger-subtle' : 'border-border-strong bg-surface-muted hover:bg-primary-subtle',
          )}
        >
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-primary shadow-card">
            <Icon className="h-6 w-6" />
          </span>
          <span className="text-base font-medium text-text">{t('statement:upload.dropzone.title')}</span>
          <span className="text-sm text-text-muted">{t('statement:upload.dropzone.hint', { maxMb: MAX_UPLOAD_MB })}</span>
          <input
            ref={ref}
            name={name}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            aria-label={t('statement:upload.dropzone.aria')}
            className="sr-only"
            onBlur={onBlur}
            onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
          />
        </label>
        {file ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-sm text-text">
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
              <span className="truncate" title={file.name}>
                {file.name}
              </span>
              <span className="shrink-0 tabular-nums text-text-muted">{sizeText(file.size)}</span>
            </span>
            <button
              type="button"
              aria-label={t('statement:upload.dropzone.remove')}
              onClick={() => onFileChange(null)}
              className="rounded-sm p-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    );
  },
);
FileDropZone.displayName = 'FileDropZone';
