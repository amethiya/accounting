import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, SearchX, Trash2 } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';

import { ApiError, deleteWebsiteLead, getWebsiteLeads, setWebsiteLeadStatus } from '../../shared/api/index.js';
import type { WebsiteLead, WebsiteLeadStatus } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatDateTimeIst } from '../../shared/lib/retention-format.js';
import {
  Alert,
  Button,
  ConfirmDialog,
  DataTable,
  DescriptionList,
  Drawer,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Pagination,
  SegmentedControl,
  StatusChip,
  toast,
} from '../../shared/ui/index.js';
import type { DataTableProps, StatusChipTone } from '../../shared/ui/index.js';

type Columns = DataTableProps<WebsiteLead>['columns'];

const STATUSES: WebsiteLeadStatus[] = ['new', 'contacted', 'closed'];
const TONE: Record<WebsiteLeadStatus, StatusChipTone> = { new: 'info', contacted: 'primary', closed: 'neutral' };
const ALL = 'all';
const KEY = ['platform', 'website-leads'];

/**
 * Commercial > Website requests (T-5003): demo requests from the public website. Open one to read it, move it along or
 * delete it. The server allows platform scope only; a 403 shows the no-access state.
 */
export function WebsiteLeadsPage() {
  const { t, i18n } = useAppTranslation(['websiteLeads', 'common']);
  const lang = i18n.language;
  const canEdit = usePermission('tasks.edit');
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WebsiteLeadStatus | null>(null);
  const [searchText, setSearchText] = useState('');
  const search = useDeferredValue(searchText);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<WebsiteLead | null>(null);
  const [confirming, setConfirming] = useState(false);

  const query = useQuery({
    queryKey: [...KEY, { status, search, page, pageSize }],
    queryFn: ({ signal }) => getWebsiteLeads({ status, search, page, pageSize }, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const onError = (error: unknown) => {
    toast({ tone: 'danger', title: t('websiteLeads:actionFailed'), description: translateApiError(error) });
    void refresh();
  };
  const move = useMutation({
    mutationFn: ({ id, next }: { id: string; next: WebsiteLeadStatus }) => setWebsiteLeadStatus(id, next),
    onSuccess: (lead) => {
      setSelected(lead);
      toast({ tone: 'success', title: t('websiteLeads:statusSaved') });
      void refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteWebsiteLead(id),
    onSuccess: () => {
      setConfirming(false);
      setSelected(null);
      toast({ tone: 'success', title: t('websiteLeads:deleted') });
      void refresh();
    },
    onError,
  });

  const columns = useMemo<Columns>(
    () => [
      { id: 'name', header: t('websiteLeads:field.name'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-medium text-text">{row.original.name}</span> },
      { id: 'organisation', header: t('websiteLeads:field.organisation'), meta: { mobile: 'subtitle' }, cell: ({ row }) => row.original.organisation ?? t('websiteLeads:notGiven') },
      { id: 'audience', header: t('websiteLeads:field.audience'), meta: { mobile: 'detail' }, cell: ({ row }) => t(`websiteLeads:audience.${row.original.audience}`) },
      { id: 'email', header: t('websiteLeads:field.email'), meta: { mobile: 'detail' }, cell: ({ row }) => row.original.email },
      { id: 'received', header: t('websiteLeads:field.received'), meta: { kind: 'date', mobile: 'detail' }, cell: ({ row }) => formatDateTimeIst(row.original.createdAt, lang) },
      {
        id: 'status',
        header: t('websiteLeads:field.status'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => <StatusChip tone={TONE[row.original.status]}>{t(`websiteLeads:status.${row.original.status}`)}</StatusChip>,
      },
    ],
    [t, lang],
  );

  const header = <PageHeader icon={Inbox} title={t('websiteLeads:title')} description={t('websiteLeads:description')} />;

  if (query.isError) {
    const forbidden = query.error instanceof ApiError && query.error.status === 403;
    return (
      <PageContainer width="wide">
        {header}
        {forbidden ? (
          <EmptyState title={t('websiteLeads:error.noAccessTitle')} description={t('websiteLeads:error.noAccess')} />
        ) : (
          <>
            <Alert tone="danger" title={t('websiteLeads:error.title')} description={translateApiError(query.error)} />
            <div>
              <Button variant="secondary" onClick={() => void query.refetch()}>
                {t('websiteLeads:error.retry')}
              </Button>
            </div>
          </>
        )}
      </PageContainer>
    );
  }

  const filtered = status !== null || search.trim() !== '';
  const data = query.data;

  return (
    <PageContainer width="wide">
      {header}
      <FilterBar
        search={{
          value: searchText,
          onChange: (value) => {
            setSearchText(value);
            setPage(1);
          },
          placeholder: t('websiteLeads:search'),
        }}
      >
        <SegmentedControl
          aria-label={t('websiteLeads:statusFilter')}
          value={status ?? ALL}
          onValueChange={(value) => {
            setStatus(STATUSES.find((s) => s === value) ?? null);
            setPage(1);
          }}
          options={[{ value: ALL, label: t('websiteLeads:all') }, ...STATUSES.map((s) => ({ value: s, label: t(`websiteLeads:status.${s}`) }))]}
        />
      </FilterBar>
      <DataTable<WebsiteLead>
        tableId="platform-website-leads"
        columns={columns}
        data={data?.data ?? []}
        loading={query.isLoading}
        sort={null}
        onSortChange={() => undefined}
        getRowId={(lead) => lead.id}
        onRowClick={setSelected}
        maxHeight="none"
        emptyState={
          filtered ? (
            <EmptyState variant="search" icon={SearchX} title={t('websiteLeads:noMatch')} />
          ) : (
            <EmptyState variant="inline" icon={Inbox} title={t('websiteLeads:empty')} description={t('websiteLeads:emptyHint')} />
          )
        }
      />
      {data && data.total > 0 ? (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={data.total}
          totalPages={data.totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}

      <Drawer open={selected !== null} onOpenChange={(open) => (open ? undefined : setSelected(null))} title={selected?.name ?? ''}>
        {selected ? (
          <div className="flex flex-col gap-6">
            <DescriptionList
              items={[
                { label: t('websiteLeads:field.organisation'), value: selected.organisation ?? t('websiteLeads:notGiven') },
                { label: t('websiteLeads:field.audience'), value: t(`websiteLeads:audience.${selected.audience}`) },
                {
                  label: t('websiteLeads:field.email'),
                  value: (
                    <a className="text-primary underline" href={`mailto:${encodeURIComponent(selected.email)}`}>
                      {selected.email}
                    </a>
                  ),
                },
                { label: t('websiteLeads:field.phone'), value: selected.phone ?? t('websiteLeads:notGiven') },
                { label: t('websiteLeads:field.language'), value: selected.locale === 'hi' ? t('websiteLeads:language.hi') : t('websiteLeads:language.en') },
                ...(selected.referralCode ? [{ label: t('websiteLeads:field.referralCode'), value: <span className="font-mono">{selected.referralCode}</span> }] : []),
                { label: t('websiteLeads:field.received'), value: formatDateTimeIst(selected.createdAt, lang) },
                { label: t('websiteLeads:field.deleteAfter'), value: formatDate(selected.deleteAfter) },
                {
                  label: t('websiteLeads:field.message'),
                  value: <span className="whitespace-pre-wrap break-words">{selected.message ?? t('websiteLeads:notGiven')}</span>,
                },
              ]}
            />
            {canEdit ? (
              <>
                <SegmentedControl
                  aria-label={t('websiteLeads:setStatus')}
                  value={selected.status}
                  onValueChange={(value) => {
                    const next = STATUSES.find((s) => s === value);
                    if (next && next !== selected.status && !move.isPending) move.mutate({ id: selected.id, next });
                  }}
                  options={STATUSES.map((s) => ({ value: s, label: t(`websiteLeads:status.${s}`) }))}
                />
                <div>
                  <Button variant="secondary" onClick={() => setConfirming(true)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t('websiteLeads:delete')}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        tone="danger"
        title={t('websiteLeads:deleteTitle')}
        description={t('websiteLeads:deleteBody')}
        confirmLabel={t('websiteLeads:delete')}
        pending={remove.isPending}
        onConfirm={() => {
          if (selected) remove.mutate(selected.id);
        }}
      />
    </PageContainer>
  );
}
