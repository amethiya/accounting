import type { PracticeNoticeRow } from '@books/shared';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Briefcase, MailWarning } from 'lucide-react';
import { useState } from 'react';

import { NoticeCards, NoticeFilters, noticeColumns } from '../../entities/notice/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { listPracticeNotices } from '../../shared/api/notices.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { translateApiError, useNoticesTranslation } from '../../shared/i18n/index.js';
import { EmptyState, FilterBar, PageContainer, PageHeader, RecordTable, col, toast } from '../../shared/ui/index.js';

/** `/practice/notices`: every client's notices in one list; a row opens the notice in that client's books. */
export function PracticeNoticesPage() {
  const { t } = useNoticesTranslation();
  const firmId = useFirmId();
  const { switchToCompany } = useActingContext();
  const list = useListQueryParams({
    allowedSortKeys: [],
    filterKeys: ['show', 'tax'],
  });
  const [opening, setOpening] = useState(false);
  const params = {
    page: list.page,
    pageSize: list.pageSize,
    search: list.search || undefined,
    show: list.filters.show ?? 'open',
    tax: list.filters.tax,
  };
  const query = useQuery({
    queryKey: ['practice', firmId, 'notices', params],
    queryFn: ({ signal }) => listPracticeNotices(firmId ?? '', params, signal),
    enabled: firmId !== null,
    placeholderData: keepPreviousData,
  });

  if (firmId === null) return <EmptyState icon={Briefcase} title={t('notices:practice.noFirm')} />;

  async function open(row: PracticeNoticeRow) {
    if (opening) return;
    setOpening(true);
    try {
      await switchToCompany(row.company.id, `/notices/${row.id}`);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <PageContainer width="wide">
      <PageHeader title={t('notices:page.practiceTitle')} description={t('notices:page.practiceDescription')} icon={MailWarning} />
      <NoticeCards summary={query.data?.summary} loading={query.isLoading} onShow={(v) => list.setFilters({ show: v === 'open' ? null : v })} />
      <FilterBar
        search={{
          value: list.searchInput,
          onChange: list.setSearchInput,
          placeholder: t('notices:list.practiceSearch'),
        }}
      >
        <NoticeFilters list={list} shows={['open', 'late', 'soon', 'replied', 'all']} />
      </FilterBar>
      <RecordTable<PracticeNoticeRow>
        tableId="practice.notices"
        query={query}
        list={list}
        what={t('notices:what')}
        emptyTitle={t('notices:list.emptyTitle')}
        onRowClick={(r) => void open(r)}
        columns={[
          col<PracticeNoticeRow>('company', t('notices:field.company'), (r) => <span className="font-medium">{r.company.name}</span>),
          ...noticeColumns<PracticeNoticeRow>(t),
        ]}
      />
    </PageContainer>
  );
}
