import { UploadCloud } from 'lucide-react';
import { useState } from 'react';

import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB } from '../../../entities/statement-upload/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

/** Drop many files at once, or click to browse. A real file input sits inside the label, so the keyboard works. */
export function StatementFilesDrop({ max, disabled, onFiles }: { max: number; disabled: boolean; onFiles: (files: File[]) => void }) {
  const { t } = useAppTranslation('clientOverview');
  const [dragging, setDragging] = useState(false);
  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) onFiles(Array.from(event.dataTransfer.files));
      }}
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-primary-subtle',
        dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted',
      )}
    >
      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-primary shadow-card">
        <UploadCloud className="h-6 w-6" />
      </span>
      <span className="text-base font-medium text-text">{t('upload.drop')}</span>
      <span className="text-sm text-text-muted">{t('upload.dropHint', { max, maxMb: MAX_UPLOAD_MB })}</span>
      <input
        type="file"
        multiple
        disabled={disabled}
        accept={ACCEPT_ATTRIBUTE}
        aria-label={t('upload.choose')}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // The same file can be picked again after it was removed from the list.
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </label>
  );
}
