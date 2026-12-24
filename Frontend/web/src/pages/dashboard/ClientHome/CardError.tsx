import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

/** A card's own failure state: names what failed and offers Retry; the rest of the home stays usable (T-1814 D8). */
export function CardError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const { t } = useAppTranslation(['errors', 'dashboard']);
  return (
    <div role="alert" className="flex flex-col items-start gap-2 px-4 py-4 text-sm text-text-muted">
      <span>{t('errors:load.title', { what })}</span>
      <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
        {t('dashboard:attention.retry')}
      </Button>
    </div>
  );
}
