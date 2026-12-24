import { Link } from 'react-router-dom';

import { CardError } from './CardError.js';
import { EngagementStatusBadge, useCompanyAccess } from '../../../entities/engagement/index.js';
import { MemberAvatar } from '../../../entities/member/index.js';
import { useActingContext } from '../../../shared/hooks/useActingContext.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, SectionCard, Skeleton, StatusChip } from '../../../shared/ui/index.js';

const MAX_NAMES = 3;
const PAGE_SIZE = 10;

/**
 * Who can see the company's books (T-1814 D5), from the access list of the acting company. Read only: revoking stays on
 * `/settings/access` with its own confirmation. Mounted only with `users.view`.
 */
export function AccessCard() {
  const { t } = useAppTranslation('dashboard');
  const { context } = useActingContext();
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const access = useCompanyAccess(companyId, { page: 1, pageSize: PAGE_SIZE });
  const entries = access.data?.data ?? [];
  return (
    <SectionCard
      className="h-full"
      title={t('client.access.title')}
      description={t('client.access.description')}
      bodyClassName="flex flex-col gap-4 p-0"
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to="/settings/access">{t('client.access.manage')}</Link>
        </Button>
      }
    >
      {access.isError ? (
        <CardError what={t('client.access.what')} onRetry={() => void access.refetch()} />
      ) : access.isPending ? (
        <div className="flex flex-col gap-3 px-4 py-4" aria-busy="true">
          <Skeleton className="h-12 w-full" />
        </div>
      ) : entries.length === 0 ? (
        <p className="px-4 py-4 text-sm text-text-muted">{t('client.access.empty')}</p>
      ) : (
        <ul aria-label={t('client.access.listLabel')} className="flex flex-col divide-y divide-border">
          {entries.map((entry) => {
            const names = entry.staff.slice(0, MAX_NAMES).map((s) => s.fullName);
            const more = entry.staff.length - names.length;
            return (
              <li key={entry.engagementId} className="flex items-start gap-3 px-4 py-3">
                <MemberAvatar name={entry.caFirmName} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-words font-medium text-text">{entry.caFirmName}</span>
                    <EngagementStatusBadge status={entry.status} />
                    {entry.isManagingFirm ? (
                      <StatusChip tone="info" dot={false}>
                        {t('client.access.managing')}
                      </StatusChip>
                    ) : null}
                  </div>
                  <p className="text-xs text-text-muted">{t('client.access.people', { count: entry.staff.length })}</p>
                  {names.length > 0 ? (
                    <p className="break-words text-sm text-text">
                      {names.join(', ')}
                      {more > 0 ? <span className="text-text-muted">{`, ${t('client.access.morePeople', { count: more })}`}</span> : null}
                    </p>
                  ) : (
                    <p className="text-sm text-text-muted">{t('client.access.noPeople')}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
