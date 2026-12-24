import { Button, EmptyState } from '@books/ui';

import { ApiError } from '../api/client.js';
import { useAppTranslation } from '../i18n/index.js';

export interface ApiErrorStateProps {
  error: unknown;
  onRetry: () => void;
  /** What could not be loaded, lowercase and plural or singular, e.g. "transactions". */
  what: string;
}

/**
 * The page-level state for a failed read (the T-0311 states): a missing
 * company, a company the caller can't act in, a missing permission, or a
 * network/5xx failure with a Retry.
 */
export function ApiErrorState({ error, onRetry, what }: ApiErrorStateProps) {
  const { t } = useAppTranslation(['errors', 'common']);
  let title = t('errors:load.title', { what });
  let retry = true;
  if (error instanceof ApiError) {
    if (error.reason === 'TENANCY_FIRM_STOPPED') {
      title = t('errors:reason.TENANCY_FIRM_STOPPED');
      retry = false;
    } else if (error.code === 'COMPANY_REQUIRED') {
      title = t('errors:load.companyRequired');
      retry = false;
    } else if (error.code === 'COMPANY_FORBIDDEN') {
      title = t('errors:load.companyForbidden');
      retry = false;
    } else if (error.code === 'FORBIDDEN') {
      title = t('errors:load.forbidden', { what });
      retry = false;
    }
  }
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <EmptyState
        title={title}
        {...(retry
          ? {
              description: t('errors:load.hint'),
              action: (
                <Button variant="secondary" onClick={onRetry}>
                  {t('common:actions.retry')}
                </Button>
              ),
            }
          : {})}
      />
    </div>
  );
}
