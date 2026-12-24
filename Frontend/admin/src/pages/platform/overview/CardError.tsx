import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button } from '../../../shared/ui/index.js';

/** Inline per-card error with a retry (T-2721 D4). */
export function CardError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <div className="flex flex-col items-start gap-3">
      <Alert tone="danger" title={t('overview.error.title')} description={translateApiError(error)} />
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t('overview.error.retry')}
      </Button>
    </div>
  );
}
