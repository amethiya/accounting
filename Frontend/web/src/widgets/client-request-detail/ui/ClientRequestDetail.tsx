import type { ClientRequestDetailView } from '@books/shared';
import { Ban, CheckCircle2, MessageSquare, Pencil, RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { RequestKindLabel, RequestStatusBadge, WaitingOnChip, requestLinkLabel, requestLinkRoute, useClientRequest, useRequestSide } from '../../../entities/client-request/index.js';
import { ReviewActorName, reviewDocumentRoute } from '../../../entities/review-item/index.js';
import { EditRequestDialog } from '../../../features/edit-client-request/index.js';
import { ReplyComposer } from '../../../features/reply-client-request/index.js';
import { TransitionRequestDialog } from '../../../features/transition-client-request/index.js';
import type { ClientRequestTransition } from '../../../shared/api/client-requests.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { usePageCrumb } from '../../../shared/lib/page-crumb.js';
import { ApiErrorState, Button, EmptyState, MoreActions, PageHeader, PageSkeleton, StatusChip } from '../../../shared/ui/index.js';
import { ClientRequestThread } from '../../client-request-thread/index.js';

export interface ClientRequestDetailProps {
  requestId: string;
  /** A client the practice works inside (T-1813); omitted for the session's own company. */
  companyId?: string | undefined;
  /** Shown above the header (a back link). */
  breadcrumbs?: ReactNode;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</dt>
      <dd className="min-w-0 text-base text-text">{children}</dd>
    </div>
  );
}

/**
 * One request (T-1811 D4): header with the status and whose turn it is, the details card, the conversation and the
 * composer. Buttons follow the server's `capabilities`, never a guess. Takes an optional `companyId` so the practice
 * screens can render it inside any client.
 */
export function ClientRequestDetail({ requestId, companyId, breadcrumbs }: ClientRequestDetailProps) {
  const { t } = useRequestsTranslation();
  const side = useRequestSide();
  const query = useClientRequest(requestId, companyId);
  const composerRef = useRef<HTMLDivElement>(null);
  const [transition, setTransition] = useState<ClientRequestTransition | null>(null);
  const [editing, setEditing] = useState(false);

  usePageCrumb(query.data ? query.data.request.ref : null);

  if (query.isLoading) return <PageSkeleton variant="detail" />;
  if (query.error || !query.data) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('requests:what')} />;
  }
  const detail: ClientRequestDetailView = query.data;
  const { request, capabilities } = detail;
  const open = request.status === 'open';
  const myTurn = open && request.waitingOn === side;

  const focusComposer = () => {
    composerRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    composerRef.current?.querySelector('textarea')?.focus();
  };

  // Primary action (D4): the client replies; the practice resolves once the client has answered, otherwise replies.
  const resolveIsPrimary = side === 'practice' && capabilities.canResolve && request.waitingOn === 'practice';
  const primary = resolveIsPrimary ? (
    <Button type="button" onClick={() => setTransition('resolve')}>
      <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
      {t('requests:actions.resolve')}
    </Button>
  ) : capabilities.canReply ? (
    <Button type="button" onClick={focusComposer}>
      <MessageSquare aria-hidden="true" className="h-4 w-4" />
      {t('requests:actions.reply')}
    </Button>
  ) : undefined;

  const linkRoute = request.link ? requestLinkRoute(request.link, reviewDocumentRoute) : null;
  const linkLabel = request.link ? requestLinkLabel(t, request.link) : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={breadcrumbs}
        title={request.title}
        description={request.ref}
        meta={
          <>
            <RequestStatusBadge status={request.status} size="md" />
            <WaitingOnChip waitingOn={request.waitingOn} status={request.status} size="md" />
            {request.priority === 'high' ? (
              <StatusChip tone="danger" size="md">
                {t('requests:priority.highChip')}
              </StatusChip>
            ) : null}
            {request.overdue && open ? (
              <StatusChip tone="danger" size="md">
                {t('requests:overdue')}
              </StatusChip>
            ) : null}
          </>
        }
        secondaryActions={
          <MoreActions label={t('requests:actions.more')}>
            {capabilities.canResolve && !resolveIsPrimary ? (
              <Button type="button" variant="outline" onClick={() => setTransition('resolve')}>
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                {t('requests:actions.resolve')}
              </Button>
            ) : null}
            {capabilities.canEdit ? (
              <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" className="h-4 w-4" />
                {t('requests:actions.edit')}
              </Button>
            ) : null}
            {capabilities.canReopen ? (
              <Button type="button" variant="outline" onClick={() => setTransition('reopen')}>
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                {t('requests:actions.reopen')}
              </Button>
            ) : null}
            {capabilities.canCancel ? (
              <div className="contents" data-tone="danger">
                <Button type="button" variant="outline" onClick={() => setTransition('cancel')}>
                  <Ban aria-hidden="true" className="h-4 w-4" />
                  {t('requests:actions.cancel')}
                </Button>
              </div>
            ) : null}
          </MoreActions>
        }
        primaryAction={primary}
      />

      {myTurn && capabilities.canReply ? (
        <p className="rounded-md border border-warning bg-warning-subtle px-4 py-2.5 text-sm font-medium text-warning" role="status">
          {side === 'client' ? t('requests:yourTurn.client') : t('requests:yourTurn.practice')}
        </p>
      ) : null}

      <dl className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-5 shadow-card sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('requests:details.kind')}>
          <RequestKindLabel kind={request.kind} />
        </Field>
        <Field label={t('requests:details.raisedBy')}>
          <ReviewActorName actor={request.raisedBy} />
        </Field>
        <Field label={t('requests:details.due')}>
          {request.dueOn ? (
            <span className={request.overdue && open ? 'font-medium text-danger' : undefined}>{formatDate(request.dueOn)}</span>
          ) : (
            <span className="text-text-muted">{t('requests:details.noDue')}</span>
          )}
        </Field>
        <Field label={t('requests:details.raisedOn')}>{formatDate(request.createdAt)}</Field>
        {request.periodLabel ? <Field label={t('requests:details.period')}>{request.periodLabel}</Field> : null}
        {request.link && linkLabel ? (
          <Field label={t('requests:details.linked')}>
            {linkRoute ? (
              <Link to={linkRoute} className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {linkLabel}
              </Link>
            ) : (
              linkLabel
            )}
          </Field>
        ) : null}
      </dl>

      {detail.messages.length === 0 ? (
        <EmptyState variant="inline" title={t('requests:thread.empty')} />
      ) : (
        <ClientRequestThread requestId={request.id} status={request.status} messages={detail.messages} companyId={companyId} />
      )}

      <div ref={composerRef}>
        <ReplyComposer requestId={request.id} status={request.status} capabilities={capabilities} companyId={companyId} />
      </div>

      {transition ? (
        <TransitionRequestDialog
          key={transition}
          action={transition}
          request={{ id: request.id, title: request.title, version: request.version }}
          companyId={companyId}
          open
          onOpenChange={(next) => !next && setTransition(null)}
        />
      ) : null}
      <EditRequestDialog request={request} companyId={companyId} open={editing} onOpenChange={setEditing} />
    </div>
  );
}
