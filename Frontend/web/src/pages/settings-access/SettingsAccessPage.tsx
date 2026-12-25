import { emailToLoginId } from '@books/shared';
import type { AccessEntry } from '@books/shared';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { EngagementStatusBadge, useCompanyAccess } from '../../entities/engagement/index.js';
import { MemberAvatar } from '../../entities/member/index.js';
import { SupportAccessCard } from '../../features/answer-support-access/index.js';
import { ChangeAccessDialog } from '../../features/revoke-company-access/index.js';
import { ApiError } from '../../shared/api/client.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import {
  ApiErrorState,
  Button,
  EmptyState,
  PageHeader,
  Pagination,
  SectionCard,
  Skeleton,
  StatusChip,
} from '../../shared/ui/index.js';

const ACCESS_PAGE_SIZE = 25;

/**
 * Settings, Access (T-0603 C): which CA firms and staff can reach this company's books, with
 * Revoke and Restore. Client side only: the server answers 403 `TENANCY_ACCESS_CLIENT_ONLY` to a
 * practice user admitted through a firm, and that renders as a proper no-access state.
 */
export function SettingsAccessPage() {
  const { t } = useAppTranslation(['practice', 'common']);
  const { context } = useActingContext();
  const companyId = context?.kind === 'company' ? context.companyId : null;
  const canEdit = usePermission('users.edit');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ACCESS_PAGE_SIZE);
  const [dialog, setDialog] = useState<{ entry: AccessEntry; action: 'revoke' | 'restore' } | null>(null);
  const query = useCompanyAccess(companyId, { page, pageSize });

  if (query.isError && !query.data) {
    if (query.error instanceof ApiError && query.error.status === 403) {
      return (
        <div className="flex flex-col gap-4">
          {/* A firm cannot see who else has access, but it answers support while the company has nobody who can (M46). */}
          {companyId ? <SupportAccessCard companyId={companyId} /> : null}
          <div className="flex min-h-[50vh] items-center justify-center">
            <EmptyState
              icon={<ShieldCheck className="h-8 w-8" />}
              title={t('practice:access.denied.title')}
              description={translateApiError(query.error)}
            />
          </div>
        </div>
      );
    }
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('practice:access.loadError')} />;
  }

  const entries = query.data?.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('practice:access.title')} description={t('practice:access.description')} />
      {companyId ? <SupportAccessCard companyId={companyId} /> : null}

      {query.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : entries.length === 0 ? (
        <EmptyState title={t('practice:access.empty.title')} description={t('practice:access.empty.body')} />
      ) : (
        <ul
          className={`flex flex-col gap-3 transition-opacity duration-fast ease-standard ${query.isPlaceholderData ? 'opacity-60' : ''}`}
          aria-busy={query.isPlaceholderData}
        >
          {entries.map((entry) => (
            <li key={entry.engagementId}>
              <AccessCard
                entry={entry}
                canEdit={canEdit}
                onRevoke={() => setDialog({ entry, action: 'revoke' })}
                onRestore={() => setDialog({ entry, action: 'restore' })}
              />
            </li>
          ))}
        </ul>
      )}

      {query.data && query.data.total > ACCESS_PAGE_SIZE ? (
        <Pagination
          page={query.data.page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          totalPages={query.data.totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}

      {dialog && companyId ? (
        <ChangeAccessDialog
          companyId={companyId}
          entry={dialog.entry}
          action={dialog.action}
          open
          onOpenChange={(open) => !open && setDialog(null)}
        />
      ) : null}
    </div>
  );
}

interface AccessCardProps {
  entry: AccessEntry;
  canEdit: boolean;
  onRevoke: () => void;
  onRestore: () => void;
}

function AccessCard({ entry, canEdit, onRevoke, onRestore }: AccessCardProps) {
  const { t } = useAppTranslation('practice');
  const changed = entry.statusChangedAt ? formatDate(entry.statusChangedAt) : null;
  return (
    <SectionCard
      title={<span className="flex flex-wrap items-center gap-2">{entry.caFirmName}</span>}
      description={t('access.since', { date: formatDate(entry.assignedAt) })}
      bodyClassName="flex flex-col gap-4"
      actions={
        <>
          <EngagementStatusBadge status={entry.status} />
          {entry.isManagingFirm ? <StatusChip tone="info" dot={false}>{t('access.managing')}</StatusChip> : null}
        </>
      }
    >
      {entry.status === 'revoked' && changed ? <p className="text-sm text-text-muted">{t('access.revokedNote', { date: changed })}</p> : null}
      {entry.status === 'ended' && changed ? (
        <p className="text-sm text-text-muted">{t('access.endedNote', { firm: entry.caFirmName, date: changed })}</p>
      ) : null}
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-medium text-text">{t('access.staffHeading')}</h4>
        {entry.staff.length === 0 ? (
          <p className="text-sm text-text-muted">{t('access.noStaff', { firm: entry.caFirmName })}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {entry.staff.map((member) => (
              <li key={member.userId} className="flex min-w-0 items-center gap-3 text-sm">
                <MemberAvatar name={member.fullName} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-text">{member.fullName}</span>
                  <span className="truncate text-text-muted">{emailToLoginId(member.email)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {canEdit && entry.status === 'active' ? (
        <div className="border-t border-border pt-4">
          <Button variant="outline" onClick={onRevoke}>
            {t('access.revoke')}
          </Button>
        </div>
      ) : null}
      {canEdit && entry.status === 'revoked' ? (
        <div className="border-t border-border pt-4">
          <Button variant="outline" onClick={onRestore}>
            {t('access.restore')}
          </Button>
        </div>
      ) : null}
    </SectionCard>
  );
}
