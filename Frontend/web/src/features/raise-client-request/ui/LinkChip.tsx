import { Link2, X } from 'lucide-react';

import { useRequestsTranslation } from '../../../shared/i18n/index.js';

export interface LinkChipProps {
  label: string;
  onRemove: () => void;
  disabled?: boolean;
}

/** The linked entry (T-1812 D3): read-only text with a remove button. */
export function LinkChip({ label, onRemove, disabled }: LinkChipProps) {
  const { t } = useRequestsTranslation();
  return (
    <div className="inline-flex max-w-full items-center gap-2 self-start rounded-md border border-border bg-surface-muted px-2.5 py-1.5 text-sm text-text">
      <Link2 aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
      <span className="min-w-0 truncate" data-testid="raise-link-chip">
        {label}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={t('requests:raise.removeLink')}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
