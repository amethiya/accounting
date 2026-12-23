import { noticeBody } from '@books/shared';
import type { NoticeView } from '@books/shared';
import { MailWarning, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { NoticeForm } from './NoticeForm.js';
import { NoticeCards, NoticeFilters, noticeColumns } from '../../entities/notice/index.js';
import { createNotice, getNoticeSummary, listNotices } from '../../shared/api/notices.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useNoticesTranslation } from '../../shared/i18n/index.js';
import { Button, Can, Checkbox, Drawer, FilterBar, PageContainer, PageHeader, RecordTable, toast } from '../../shared/ui/index.js';

/** `/notices`: what the tax office sent, the most urgent reply first. */
export function NoticesPage() {
  const { t } = useNoticesTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({
    allowedSortKeys: [],
    filterKeys: ['show', 'tax', 'mine'],
  });
  const [adding, setAdding] = useState(false);
  const summary = useModuleQuery(['notices', 'summary'], getNoticeSummary);
  const mine = list.filters.mine === 'true';
  const params = {
    page: list.page,
    pageSize: list.pageSize,
    search: list.search || undefined,
    show: list.filters.show ?? 'open',
    tax: list.filters.tax,
    mine,
  };
  const query = useModuleQuery(['notices', 'list', params], (signal) => listNotices(params, signal));
  const create = useModuleMutation(createNotice);
  const add = (
    <Can permission="gst.create">
      <Button onClick={() => setAdding(true)}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('notices:list.new')}
      </Button>
    </Can>
  );

  return (
    <PageContainer width="wide">
      <PageHeader title={t('notices:page.title')} description={t('notices:page.description')} icon={MailWarning} primaryAction={add} />
      <NoticeCards summary={summary.data} loading={summary.isLoading} onShow={(v) => list.setFilters({ show: v === 'open' ? null : v })} />
      <FilterBar
        search={{
          value: list.searchInput,
          onChange: list.setSearchInput,
          placeholder: t('notices:list.search'),
        }}
      >
        <NoticeFilters list={list} shows={['open', 'late', 'soon', 'replied', 'closed', 'all']} />
        <Checkbox label={t('notices:list.mine')} checked={mine} onChange={(e) => list.setFilter('mine', e.target.checked ? 'true' : null)} />
      </FilterBar>
      <RecordTable<NoticeView>
        tableId="notices.list"
        query={query}
        list={list}
        what={t('notices:what')}
        emptyTitle={t('notices:list.emptyTitle')}
        emptyBody={t('notices:list.emptyBody')}
        onRowClick={(r) => navigate(`/notices/${r.id}`)}
        columns={noticeColumns<NoticeView>(t)}
      />
      <Drawer open={adding} onOpenChange={setAdding} title={t('notices:list.new')} size="lg">
        <NoticeForm
          schema={noticeBody}
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const made = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/notices/${made.id}`);
          }}
        />
      </Drawer>
    </PageContainer>
  );
}
