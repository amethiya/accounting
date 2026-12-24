import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';

import { PaperKindIcon } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { cn } from '../../shared/ui/index.js';

interface PaperKindPickerProps {
  value: PortalUploadKind | '';
  onChange: (next: PortalUploadKind) => void;
  /** Wired by the form. */
  id?: string;
}

/** What the papers are, as big buttons with a picture. */
export function PaperKindPicker({ value: chosen, onChange, ...wiring }: PaperKindPickerProps) {
  const { t } = useAppTranslation('portal');
  return (
    <div {...wiring} role="radiogroup" aria-label={t('send.kindLabel')} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {PORTAL_UPLOAD_KINDS.map((value) => (
        <label
          key={value}
          className={cn(
            'relative flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border p-2 text-center text-sm transition-colors last:col-span-2 sm:last:col-span-1',
            chosen === value ? 'border-primary bg-primary-subtle font-medium text-primary' : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
          )}
        >
          <input
            type="radio"
            name="paper-kind"
            checked={chosen === value}
            onChange={() => onChange(value)}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <PaperKindIcon kind={value} className="h-5 w-5" />
          {t(`kind.${value}`)}
        </label>
      ))}
    </div>
  );
}
