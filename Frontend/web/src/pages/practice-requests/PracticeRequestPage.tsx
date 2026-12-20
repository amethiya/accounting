import { Building2, ChevronRight, ExternalLink, SkipForward } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import type { PracticeRequestNavState } from './PracticeRequestsPage.js';
import {
  PRACTICE_REQUESTS_ROUTE,
  practiceRequestRoute,
  useClientContext,
  useClientRequest,
  usePracticeClientRequestClients,
  usePracticeClientRequests,
} from '../../entities/client-request/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { translateApiError, useRequestsTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState, PageContainer, toast } from '../../shared/ui/index.js';
import { ClientRequestDetail } from '../../widgets/client-request-detail/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_CLASS =
  'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * `/practice/requests/:companyId/:requestId` (T-1813 D3): one request inside a client without switching context. The
 * client id comes from the URL (a row the user opened) and travels as `X-Company-Id` on every call; the acting
 * context stays the firm.
 */
export function PracticeRequestPage() {
  const { companyId, requestId } = useParams();
  const { t } = useRequestsTranslation();
  if (!companyId || !requestId || !UUID.test(companyId) || !UUID.test(requestId)) {
    return (
      <PageContainer width="default">
        <EmptyState
          title={t('requests:page.notFound')}
          action={
            <Link to={PRACTICE_REQUESTS_ROUTE} className={LINK_CLASS}>
              {t('requests:practice.page.back')}
            </Link>
          }
        />
      </PageContainer>
    );
  }
  return <RequestScreen companyId={companyId} requestId={requestId} />;
}

function RequestScreen({ companyId, requestId }: { companyId: string; requestId: string }) {
  const { t } = useRequestsTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as PracticeRequestNavState | null) ?? null;
  const { switchToCompany } = useActingContext();
  const [opening, setOpening] = useState(false);

  // The client's name: from the row that was opened, else the firm's client facet, else the client's own home context.
  const facet = usePracticeClientRequestClients();
  const home = useClientContext({ companyId, enabled: !state?.company || state.company.id !== companyId });
  const clientName =
    (state?.company?.id === companyId ? state.company.name : undefined) ??
    facet.data?.clients.find((c) => c.companyId === companyId)?.name ??
    home.context?.companyName ??
    t('requests:practice.page.thisClient');

  const request = useClientRequest(requestId, companyId);
  const status = request.data?.request.status;
  const ref = request.data?.request.ref;

  // "Next answered request": the row after this one in the list the user came from; without that (a deep link),
  // the first answered request that is not this one.
  const queue = state?.queue;
  const fallback = usePracticeClientRequests({ status: ['open'], waitingOn: 'practice', sort: 'lastActivity:desc' }, { enabled: status === 'resolved' && !queue });
  const next = (() => {
    if (queue) {
      const index = queue.findIndex((q) => q.id === requestId);
      return queue.slice(index + 1).find((q) => q.id !== requestId) ?? null;
    }
    const row = fallback.rows.find((r) => r.id !== requestId);
    return row ? { companyId: row.company.id, id: row.id } : null;
  })();
  const goNext = () => {
    if (!next) return;
    const rest = queue ? queue.slice(queue.findIndex((q) => q.id === next.id)) : undefined;
    const nextState: PracticeRequestNavState = { ...(rest ? { queue: rest } : {}), ...(state?.from !== undefined ? { from: state.from } : {}) };
    void navigate(practiceRequestRoute(next.companyId, next.id), { state: nextState });
  };

  async function openBooks() {
    setOpening(true);
    try {
      await switchToCompany(companyId);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      setOpening(false);
    }
  }

  const backTo = `${PRACTICE_REQUESTS_ROUTE}${state?.from ?? ''}`;
  const header = (
    <div className="flex flex-col gap-3">
      <nav aria-label={t('requests:practice.page.breadcrumb')} className="flex flex-wrap items-center gap-1 text-sm text-text-muted">
        <Link to={backTo} className={LINK_CLASS}>
          {t('requests:practice.page.back')}
        </Link>
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
        <span className="max-w-[16rem] truncate" title={clientName}>
          {clientName}
        </span>
        {ref ? (
          <>
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
            <span className="tabular-nums" aria-current="page">
              {ref}
            </span>
          </>
        ) : null}
      </nav>
      <section
        aria-label={t('requests:practice.page.clientHeader')}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-primary-subtle px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Building2 aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('requests:practice.page.client')}</div>
            <div className="truncate text-base font-semibold text-text" title={clientName}>
              {clientName}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === 'resolved' && next ? (
            <Button type="button" onClick={goNext}>
              <SkipForward aria-hidden="true" className="h-4 w-4" />
              {t('requests:practice.page.next')}
            </Button>
          ) : null}
          <Button type="button" variant="outline" loading={opening} onClick={() => void openBooks()}>
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
            {t('requests:practice.page.openBooks')}
          </Button>
        </div>
      </section>
    </div>
  );

  return (
    <PageContainer width="default">
      <ClientRequestDetail requestId={requestId} companyId={companyId} breadcrumbs={header} />
    </PageContainer>
  );
}
