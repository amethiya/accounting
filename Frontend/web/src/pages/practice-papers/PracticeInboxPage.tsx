import { Inbox } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';

import { PRACTICE_CUSTOMER_LOGINS_PATH, useFirmPapers } from '../../entities/customer-paper/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, Pagination } from '../../shared/ui/index.js';
import { PAPER_FILTER_KEYS, PaperFilters, paperQueryOf } from '../../widgets/paper-filters/index.js';
import { PaperTable } from '../../widgets/paper-table/index.js';

/** Only a real id reaches the server; anything else in the address bar is ignored. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** `/practice/papers`: what every customer sent, oldest work first to clear. Starts on the new ones. */
export function PracticeInboxPage() {
  const firmId = useOutletContext<string>();
  const { t } = useAppTranslation(['portal', 'common']);
  const canMark = usePermission('portal.approve');
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: [...PAPER_FILTER_KEYS, 'customer'], defaultPageSize: 25 });
  const query = paperQueryOf(params, 'new');
  const customer = params.filters['customer'];
  const companyId = customer && UUID.test(customer) ? customer : undefined;
  const list = useFirmPapers(firmId, { ...query, ...(companyId ? { companyId } : {}) });
  const data = list.data;
  const narrowed = params.search !== '' || query.kind !== undefined || query.period !== undefined || companyId !== undefined;
  const never = data !== undefined && !narrowed && data.counts.new + data.counts.done + data.counts.resend === 0;

  return (
    <>
      <PaperFilters
        params={params}
        query={query}
        usual="new"
        side="accountant"
        counts={data?.counts}
        searchPlaceholder={t('portal:inbox.search')}
        resultCount={data ? t('portal:papers.count', { count: data.total }) : undefined}
        extraChips={companyId ? [{ key: 'customer', label: data?.data[0]?.company.name ?? t('portal:inbox.oneCustomer'), onRemove: () => params.setFilter('customer', null) }] : []}
      />
      {list.isError && !data ? (
        <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('portal:papers.what')} />
      ) : (
        <PaperTable
          papers={(data?.data ?? []).map((p) => ({ ...p, canRemove: false }))}
          loading={list.isPending}
          side="accountant"
          showCustomer
          canMark={canMark}
          downloadFrom={{ firmId }}
          emptyState={
            never ? (
              <EmptyState
                icon={Inbox}
                title={t('portal:inbox.empty')}
                description={t('portal:inbox.emptyHint')}
                action={
                  <Button asChild>
                    <Link to={PRACTICE_CUSTOMER_LOGINS_PATH}>{t('portal:inbox.emptyAction')}</Link>
                  </Button>
                }
              />
            ) : narrowed ? (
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
              <EmptyState icon={Inbox} title={t(query.status === 'new' ? 'portal:inbox.allDone' : 'portal:papers.emptyFiltered')} />
            )
          }
        />
      )}
      {data && data.total > 0 ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} totalPages={data.totalPages} onPageChange={params.setPage} onPageSizeChange={params.setPageSize} />
      ) : null}
    </>
  );
}
