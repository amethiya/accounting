import type { SupportAccess, SupportAccessState } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Eye, LifeBuoy, MessageCircleQuestion, ThumbsUp } from 'lucide-react';
import { useState } from 'react';

import { RequestSupportAccessDrawer } from '../../features/request-support-access/index.js';
import { endSupportAccess, listSupportAccess } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDateTimeIst } from '../../shared/lib/retention-format.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, EmptyState, PageContainer, PageHeader, Pagination, SectionCard, Skeleton, StatusChip, toast } from '../../shared/ui/index.js';

const TONE: Record<SupportAccessState, 'success' | 'warning' | 'neutral' | 'danger'> = {
  requested: 'warning',
  active: 'success',
  declined: 'danger',
  withdrawn: 'neutral',
  ended: 'neutral',
  expired: 'neutral',
  unanswered: 'neutral',
};
/** The main app, where the books are read. Without it the page says where to go. */
const WEB_URL = import.meta.env.VITE_WEB_APP_URL || null;

function HowItWorks() {
  const { t } = useAppTranslation('support');
  const steps = [
    { icon: MessageCircleQuestion, text: t('how.ask') },
    { icon: ThumbsUp, text: t('how.approve') },
    { icon: Eye, text: t('how.look') },
    { icon: ClipboardList, text: t('how.record') },
  ];
  return (
    <ol aria-label={t('how.title')} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-3 rounded-md border border-border bg-surface p-3 text-sm text-text">
          <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          {text}
        </li>
      ))}
    </ol>
  );
}

/** `/support-access` (M46): ask a company for read-only access, see the answer, and finish early. */
export function SupportAccessPage() {
  const { t, i18n } = useAppTranslation('support');
  const when = (iso: string) => formatDateTimeIst(iso, i18n.language);
  const queryClient = useQueryClient();
  const isPartner = useSessionStore((s) => s.defaultScope?.scopeType === 'partner');
  const canView = usePermission('tasks.view') && !isPartner;
  const canAsk = usePermission('tasks.create') && canView;
  const [asking, setAsking] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const query = useQuery({
    queryKey: ['support-access', 'list', page, pageSize],
    queryFn: ({ signal }) => listSupportAccess({ page, pageSize }, signal),
    enabled: canView,
    retry: false,
    // The answer comes from the customer, so look again now and then while the page is open.
    refetchInterval: 30_000,
  });
  const finish = useMutation({
    mutationFn: (row: SupportAccess) => endSupportAccess(row.id),
    onSuccess: (row) => toast({ tone: 'success', title: row.state === 'withdrawn' ? t('withdrawn') : t('ended') }),
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['support-access', 'list'] }),
  });

  const header = (
    <PageHeader
      icon={LifeBuoy}
      title={t('title')}
      description={t('description')}
      {...(canAsk
        ? {
            primaryAction: (
              <Button type="button" onClick={() => setAsking(true)}>
                {t('ask')}
              </Button>
            ),
          }
        : {})}
    />
  );
  if (!canView) {
    return (
      <PageContainer width="wide">
        {header}
        <EmptyState title={t('noAccess.title')} description={t('noAccess.description')} />
      </PageContainer>
    );
  }

  const rows = query.data?.data ?? [];
  return (
    <PageContainer width="wide">
      {header}
      <HowItWorks />
      {query.isError ? (
        <>
          <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
          <div>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </>
      ) : null}
      {query.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {query.data && rows.length === 0 ? <EmptyState icon={LifeBuoy} title={t('empty')} description={t('emptyHint')} /> : null}
      {rows.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id}>
              <SectionCard
                title={row.company.name}
                description={`${t('list.asked')}: ${when(row.requestedAt)} · ${t('list.who')}: ${row.isMine ? t('list.you') : row.requestedBy.fullName}`}
                actions={
                  <StatusChip tone={TONE[row.state]}>
                    {t(`state.${row.state}`, { time: row.expiresAt ? when(row.expiresAt) : '' })}
                  </StatusChip>
                }
              >
                <p className="whitespace-pre-line break-words text-sm text-text">{row.reason}</p>
                {row.isMine && row.state === 'active' && !WEB_URL ? (
                  <p className="mt-2 text-sm text-text-muted">{t('openHint', { company: row.company.name })}</p>
                ) : null}
                {row.isMine && (row.state === 'requested' || row.state === 'active') ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {row.state === 'active' && WEB_URL ? (
                      <Button asChild size="sm">
                        <a href={WEB_URL} target="_blank" rel="noreferrer">
                          {t('openBooks')}
                        </a>
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="secondary" disabled={finish.isPending} onClick={() => finish.mutate(row)}>
                      {row.state === 'requested' ? t('withdraw') : t('end')}
                    </Button>
                  </div>
                ) : null}
              </SectionCard>
            </li>
          ))}
        </ul>
      ) : null}
      {query.data && query.data.total > pageSize ? (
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
      {asking ? <RequestSupportAccessDrawer onClose={() => setAsking(false)} /> : null}
    </PageContainer>
  );
}
