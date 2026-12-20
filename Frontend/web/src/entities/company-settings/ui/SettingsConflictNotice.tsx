import { useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button } from '../../../shared/ui/index.js';

export interface SettingsConflictNoticeProps {
  onReload: () => void;
  reloading: boolean;
}

/** T-0903 D2: someone else saved first. Nothing is overwritten or re-applied until the person chooses Reload. */
export function SettingsConflictNotice({ onReload, reloading }: SettingsConflictNoticeProps) {
  const { t } = useSettingsTranslation();
  return (
    <Alert
      tone="warning"
      title={t('settings:conflict.title')}
      description={
        <span className="flex flex-col items-start gap-2">
          <span>{t('settings:conflict.description')}</span>
          <Button type="button" size="sm" variant="secondary" loading={reloading} onClick={onReload}>
            {t('settings:conflict.reload')}
          </Button>
        </span>
      }
    />
  );
}
