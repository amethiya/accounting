import type { ReactNode } from 'react';

import { useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Button, StatusChip } from '../../../shared/ui/index.js';

export interface SectionFooterProps {
  busy: boolean;
  /** The caller lacks `settings.edit`: no Save, only the note that the section is read-only. */
  readOnly: boolean;
  disabled?: boolean;
  /** Unsaved edits exist: shows the "Unsaved changes" indicator. */
  dirty?: boolean;
  extra?: ReactNode;
  /** Overrides "Save changes" (the company profile says "Save company"). */
  saveLabel?: string;
}

/** Save bar shared by every settings card; a read-only viewer sees the note instead of a button. */
export function SectionFooter({ busy, readOnly, disabled, dirty, extra, saveLabel }: SectionFooterProps) {
  const { t } = useSettingsTranslation();
  if (readOnly) {
    return <p className="border-t border-border bg-surface-muted px-4 py-3 text-sm text-text-muted sm:px-6">{t('settings:readOnly')}</p>;
  }
  return (
    <div className="flex flex-col-reverse gap-3 border-t border-border bg-surface-muted px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="min-h-6" aria-live="polite">
        {dirty ? <StatusChip tone="warning">{t('settings:unsaved')}</StatusChip> : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {extra}
        <Button type="submit" loading={busy} disabled={disabled === true}>
          {saveLabel ?? t('settings:action.save')}
        </Button>
      </div>
    </div>
  );
}
