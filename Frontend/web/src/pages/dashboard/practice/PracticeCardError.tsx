import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, Card } from '../../../shared/ui/index.js';

/** A practice card's own failure state: names what failed and offers Retry; the rest of the Home stays usable. */
export function PracticeCardError({ label, onRetry, className }: { label: string; onRetry: () => void; className?: string }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <Card role="alert" className={`flex flex-col items-start gap-3 p-5 ${className ?? ''}`}>
      <h3 className="text-base font-semibold text-text">{label}</h3>
      <p className="text-sm text-text-muted">{t('practice.dash.loadFailed', { label })}</p>
      <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
        {t('practice.dash.retry')}
      </Button>
    </Card>
  );
}
