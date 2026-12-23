import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';
import { Inbox, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { isPeriod, usePapers, usePapersCompanyId, usePapersSummary } from '../../entities/customer-paper/index.js';
import { SendPapersDialog } from '../../features/send-papers/index.js';
import { useCompanyName } from '../../features/switch-acting-context/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { ApiErrorState, Button, EmptyState, PageContainer, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { PAPER_FILTER_KEYS, paperQueryOf, usePaperList } from '../../widgets/paper-list/index.js';
import { PaperTable } from '../../widgets/paper-table/index.js';
import { PapersByMonth } from '../../widgets/papers-by-month/index.js';

/**
 * `/papers`: every paper one customer sent, by month. The customer sends here and sees what became of each; the
 * accountant, inside that customer, opens and finishes them here.
 */
export function PapersPage() {
  const { t } = useAppTranslation(['portal', 'common']);
  const companyId = usePapersCompanyId();
  const canSend = usePermission('portal.create');
  const canMark = usePermission('portal.approve');
  // The owner of the company holds every right too, but is still the one who sends.
  const fromFirm = useSessionStore((s) => s.via !== null && s.via.scopeType !== 'company');
  const side = fromFirm ? 'accountant' : 'customer';
  const companyName = useCompanyName(companyId).data ?? '';
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: PAPER_FILTER_KEYS, defaultPageSize: 25 });
  const query = paperQueryOf(params, null);
  const list = usePapers(query);
  const settings = usePaperList({ params, query, usual: null, side, data: list.data, searchPlaceholder: t('portal:papers.search') });
  const summary = usePapersSummary();
  const [sending, setSending] = useState<{ kind?: PortalUploadKind; period?: string } | null>(null);

  // A link such as /papers?send=bank_statement&month=2026-11 opens the send window once, then leaves the address clean.
  const [address, setAddress] = useSearchParams();
  const asked = address.get('send');
  useEffect(() => {
    if (asked === null) return;
    const kind = PORTAL_UPLOAD_KINDS.find((k) => k === asked);
    const month = address.get('month') ?? undefined;
    if (canSend) setSending({ ...(kind ? { kind } : {}), ...(isPeriod(month) ? { period: month } : {}) });
    setAddress(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('send');
        next.delete('month');
        return next;
      },
      { replace: true },
    );
  }, [asked, address, canSend, setAddress]);

  const data = list.data;
  const filtered = params.search !== '' || query.status !== undefined || query.kind !== undefined || query.period !== undefined;
  const sendButton = canSend ? (
    <Button type="button" onClick={() => setSending({})}>
      <Upload aria-hidden="true" className="h-4 w-4" />
      {t(side === 'customer' ? 'portal:send.open' : 'portal:send.openForCustomer')}
    </Button>
  ) : null;

  return (
    <PageContainer width="wide">
      <PageHeader icon={Inbox} title={t('portal:papers.title')} description={t(`portal:papers.description.${side}`)} primaryAction={sendButton} />
      {summary.isPending ? <Skeleton className="h-64 w-full" /> : summary.data ? <PapersByMonth months={summary.data.months} onSend={canSend ? (kind, period) => setSending({ kind, period }) : undefined} /> : null}
        <PaperTable
          papers={(data?.data ?? []).map((p) => ({ ...p, company: { id: companyId, name: companyName } }))}
          loading={list.isPending}
          side={side}
          showCustomer={false}
          // With no accounting firm behind the company, its own people finish the papers.
          canMark={canMark && (fromFirm || summary.data?.accountant === null)}
          downloadFrom={{ companyId }}
          list={settings}
          error={list.isError && !data ? <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('portal:papers.what')} /> : undefined}
          emptyState={
            filtered ? (
              <EmptyState
                variant="search"
                title={t('portal:papers.emptyFiltered')}
                action={
                  <Button type="button" variant="outline" onClick={params.clearFilters}>
                    {t('common:actions.clearFilters')}
                  </Button>
                }
              />
            ) : (
              <EmptyState icon={Inbox} title={t('portal:papers.empty')} description={t(`portal:papers.emptyHint.${side}`)} action={sendButton} />
            )
          }
        />
      <SendPapersDialog open={sending !== null} onOpenChange={(open) => !open && setSending(null)} kind={sending?.kind} period={sending?.period} accountant={summary.data?.accountant ?? null} />
    </PageContainer>
  );
}
