import type { UseQueryResult } from '@tanstack/react-query';

import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button } from '../../shared/ui/index.js';

export function LoadFailed({ query }: { query: Pick<UseQueryResult, 'error' | 'refetch'> }) {
  const { t } = useAppTranslation('customers');
  return (
    <>
      <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
      <div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    </>
  );
}
