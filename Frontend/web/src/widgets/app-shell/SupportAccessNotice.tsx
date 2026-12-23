import { Link, useLocation } from 'react-router-dom';

import { useCompanySupportAccess } from '../../entities/support-access/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert } from '../../shared/ui/index.js';

const ANSWER_PATH = '/settings/access';

/**
 * M46, above every page. For the company: support is waiting for an answer. For support: you are reading with permission,
 * until when. Nobody else sees anything, and nothing is asked of the server for them.
 */
export function SupportAccessNotice() {
  const { t } = useAppTranslation('practice');
  const { context, via } = useActingContext();
  const { pathname } = useLocation();
  const until = useSessionStore((state) => state.supportAccessUntil);
  const canEdit = usePermission('users.edit');
  const mayAnswer = canEdit && (via?.scopeType === 'company' || via?.scopeType === 'ca_firm') && pathname !== ANSWER_PATH;
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const open = useCompanySupportAccess(mayAnswer ? companyId : null, 'open', { poll: true });

  if (until) {
    return <Alert className="mb-4" tone="info" title={t('support.banner.reading')} description={t('support.banner.readingBody', { time: formatDateTime(until) })} />;
  }
  if (!mayAnswer || !open.data?.canDecide || !open.data.data.some((row) => row.state === 'requested')) return null;
  return (
    <Alert
      className="mb-4"
      tone="warning"
      title={t('support.banner.asked')}
      description={
        <>
          {t('support.banner.askedBody')}{' '}
          <Link className="font-medium text-primary underline" to={ANSWER_PATH}>
            {t('support.banner.review')}
          </Link>
        </>
      }
    />
  );
}
