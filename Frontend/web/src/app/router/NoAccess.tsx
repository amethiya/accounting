import { Link } from 'react-router-dom';

import { ActingContextSwitcher, NothingOpen } from '../../features/switch-acting-context/index.js';
import { modeOf } from '../../shared/hooks/useActingContext.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

/** What a page the user cannot open shows. Someone with several companies who has not chosen one is asked to choose, not told off. */
export function NoAccess() {
  const { t } = useAppTranslation('common');
  const noCompanyYet = useSessionStore((state) => state.permissions.length === 0 && modeOf(state.actingContext ?? state.resolvedContext) === 'none');
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      {noCompanyYet ? (
        <NothingOpen title={t('chooseCompany.title')} description={t('chooseCompany.description')} action={<ActingContextSwitcher />} />
      ) : (
        <EmptyState
          title={t('noAccess.title')}
          description={t('noAccess.description')}
          action={
            <Button asChild>
              <Link to="/">{t('noAccess.back')}</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
