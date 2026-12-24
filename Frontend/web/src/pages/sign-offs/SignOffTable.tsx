import { SIGN_OFF_KINDS, SIGN_OFF_STATUSES } from '@books/shared';
import type { SignOffListQuery, SignOffListResponse, SignOffView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Signature } from 'lucide-react';
import type { ReactNode } from 'react';

import { SignOffStatusChip, useSignOffLabel } from '../../entities/sign-off/index.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Button, DataTable, EmptyState } from '../../shared/ui/index.js';

export const SIGN_OFF_FILTER_KEYS = ['status', 'kind'];

/** What the address bar asks for. Unknown values are ignored. */
export function signOffQueryOf(params: UseListQueryParamsResult): Partial<SignOffListQuery> {
  const status = SIGN_OFF_STATUSES.find((s) => s === params.filters['status']);
  const kind = SIGN_OFF_KINDS.find((k) => k === params.filters['kind']);
  return { page: params.page, pageSize: Math.min(params.pageSize, 100), ...(status ? { status } : {}), ...(kind ? { kind } : {}) };
}

export interface SignOffTableProps {
  params: UseListQueryParamsResult;
  data: SignOffListResponse | undefined;
  loading: boolean;
  error?: ReactNode;
  /** The firm's list names the customer on every row and can be searched. */
  ofFirm: boolean;
  emptyHint: string;
  emptyAction?: ReactNode;
  onOpen: (row: SignOffView) => void;
}

/** Everything sent for approval, newest first: what it is, how it stands, and who answered when. */
export function SignOffTable({ params, data, loading, error, ofFirm, emptyHint, emptyAction, onOpen }: SignOffTableProps) {
  const { t } = useAppTranslation(['signOff', 'common']);
  const labelOf = useSignOffLabel();
  const query = signOffQueryOf(params);
  const narrowed = params.search !== '' || query.status !== undefined || query.kind !== undefined;
  const none = <span className="text-text-subtle">—</span>;

  const columns: ColumnDef<SignOffView, unknown>[] = [
    ...(ofFirm
      ? [
          {
            id: 'customer',
            header: t('signOff:column.customer'),
            meta: { kind: 'text', label: t('signOff:column.customer'), mobile: 'title' },
            cell: ({ row }) => <span className="font-medium text-text">{row.original.company.name}</span>,
          } satisfies ColumnDef<SignOffView, unknown>,
        ]
      : []),
    { id: 'what', header: t('signOff:column.what'), meta: { kind: 'text', label: t('signOff:column.what'), mobile: ofFirm ? 'detail' : 'title' }, cell: ({ row }) => <span className={ofFirm ? undefined : 'font-medium text-text'}>{labelOf(row.original)}</span> },
    { id: 'status', header: t('signOff:column.status'), meta: { kind: 'status', label: t('signOff:column.status'), mobile: 'detail' }, cell: ({ row }) => <SignOffStatusChip status={row.original.status} /> },
    { id: 'sent', header: t('signOff:column.sent'), meta: { kind: 'date', label: t('signOff:column.sent'), mobile: 'detail' }, cell: ({ row }) => formatDate(row.original.requestedAt) },
    { id: 'due', header: t('signOff:column.due'), meta: { kind: 'date', label: t('signOff:column.due'), mobile: 'detail' }, cell: ({ row }) => (row.original.dueOn ? formatDate(row.original.dueOn) : none) },
    {
      id: 'answer',
      header: t('signOff:column.answer'),
      meta: { kind: 'text', label: t('signOff:column.answer'), mobile: 'detail' },
      cell: ({ row: { original: s } }) => (s.decidedByName && s.decidedAt ? t('signOff:answered', { name: s.decidedByName, date: formatDate(s.decidedAt) }) : none),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={data?.data ?? []}
      loading={loading}
      error={error}
      {...(ofFirm ? { search: { value: params.searchInput, onChange: params.setSearchInput, placeholder: t('signOff:search') } } : {})}
      filters={{
        fields: [
          { type: 'select', name: 'status', label: t('signOff:column.status'), placeholder: t('signOff:all'), options: SIGN_OFF_STATUSES.map((value) => ({ value, label: t(`signOff:status.${value}`) })) },
          { type: 'select', name: 'kind', label: t('signOff:column.what'), placeholder: t('signOff:all'), options: SIGN_OFF_KINDS.map((value) => ({ value, label: t(`signOff:kind.${value}`) })) },
        ],
        values: { status: query.status, kind: query.kind },
        onApply: params.setFilters,
      }}
      resultCount={data ? t('signOff:count', { count: data.total }) : undefined}
      pagination={{
        enabled: data !== undefined && data.total > 0,
        page: data?.page ?? 1,
        pageSize: data?.pageSize ?? params.pageSize,
        total: data?.total ?? 0,
        totalPages: data?.totalPages ?? 1,
        onPageChange: params.setPage,
        onPageSizeChange: params.setPageSize,
      }}
      getRowId={(s) => s.id}
      onRowClick={onOpen}
      maxHeight="none"
      emptyState={
        narrowed ? (
          <EmptyState
            variant="search"
            title={t('signOff:emptyFiltered')}
            action={
              <Button type="button" variant="outline" onClick={params.clearFilters}>
                {t('common:actions.clearFilters')}
              </Button>
            }
          />
        ) : (
          <EmptyState icon={Signature} title={t('signOff:empty')} description={emptyHint} action={emptyAction} />
        )
      }
    />
  );
}
