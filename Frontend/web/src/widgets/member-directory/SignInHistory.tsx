import type { SignInItem, SignInQuery } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useMembers } from '../../entities/member/index.js';
import { listSignIns, type UsersScope } from '../../shared/api/users.js';
import { useUsersTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { ApiErrorState, DataTable, EmptyState, SectionCard, StatusChip, tablePages } from '../../shared/ui/index.js';

/** When the people here signed in, from which device, and the tries that failed (T-6507). */
export function SignInHistory({ scope }: { scope: UsersScope }) {
  const { t } = useUsersTranslation();
  const [filters, setFilters] = useState<Record<string, string | undefined>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const params = { ...filters, page, pageSize } as Partial<SignInQuery>;
  const query = useQuery({
    queryKey: ['users', scope.kind, scope.kind === 'company' ? scope.companyId : scope.firmId, 'sign-ins', params],
    queryFn: ({ signal }) => listSignIns(scope, params, signal),
    placeholderData: (previous) => previous,
  });
  const people = useMembers(scope, { page: 1, pageSize: 100, status: 'all' }, true);

  return (
    <SectionCard title={t('users:signIns.title')} description={t('users:signIns.description')} bodyClassName="flex flex-col gap-4 p-4">
      <DataTable<SignInItem>
        tableId="users.signIns"
        data={query.data?.data ?? []}
        loading={query.isLoading}
        error={query.isError && !query.data ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('users:signIns.title')} /> : undefined}
        getRowId={(row) => row.id}
        columns={[
          { id: 'at', header: t('users:signIns.at'), accessorFn: (r) => r.at, cell: ({ row }) => <span className="tabular-nums">{formatDateTime(row.original.at)}</span> },
          {
            id: 'user',
            header: t('users:signIns.user'),
            accessorFn: (r) => r.user.name,
            cell: ({ row }) => (
              <span className="flex min-w-0 flex-col">
                <span className="font-medium text-text">{row.original.user.name}</span>
                <span className="break-all text-xs text-text-muted">{row.original.user.login}</span>
              </span>
            ),
            meta: { mobile: 'title' },
          },
          {
            id: 'result',
            header: t('users:signIns.result'),
            accessorFn: (r) => r.result,
            cell: ({ row: { original: r } }) => (
              <StatusChip tone={r.result === 'failed' ? 'danger' : r.end ? 'neutral' : 'success'}>
                {r.failure ? t(`users:signIns.failure.${r.failure}`) : r.result === 'signed_in' && !r.end ? t('users:signIns.stillIn') : t(`users:signIns.results.${r.result}`)}
              </StatusChip>
            ),
          },
          { id: 'device', header: t('users:signIns.device'), accessorFn: (r) => r.device ?? '—' },
          { id: 'ip', header: t('users:signIns.ip'), accessorFn: (r) => r.ipAddress ?? '—' },
          {
            id: 'ended',
            header: t('users:signIns.ended'),
            accessorFn: (r) => r.endedAt ?? '',
            cell: ({ row: { original: r } }) =>
              r.endedAt && r.end ? (
                <span className="flex flex-col">
                  <span className="tabular-nums">{formatDateTime(r.endedAt)}</span>
                  <span className="text-xs text-text-muted">{t(`users:signIns.end.${r.end}`)}</span>
                </span>
              ) : (
                '—'
              ),
          },
        ]}
        filters={{
          fields: [
            { type: 'select', name: 'userId', label: t('users:signIns.user'), placeholder: t('users:signIns.everyone'), options: (people.data?.data ?? []).map((m) => ({ value: m.userId, label: m.fullName })) },
            { type: 'select', name: 'result', label: t('users:signIns.result'), placeholder: t('users:signIns.all'), options: (['signed_in', 'failed'] as const).map((value) => ({ value, label: t(`users:signIns.results.${value}`) })) },
            { type: 'date', name: 'dateFrom', label: t('users:signIns.from') },
            { type: 'date', name: 'dateTo', label: t('users:signIns.to') },
          ],
          values: filters,
          onApply: (next) => {
            setFilters(Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value ?? undefined])));
            setPage(1);
          },
        }}
        pagination={tablePages(query.data, {
          page,
          pageSize,
          setPage,
          setPageSize: (size) => {
            setPageSize(size);
            setPage(1);
          },
        })}
        emptyState={<EmptyState title={t('users:signIns.emptyTitle')} description={t('users:signIns.emptyBody')} />}
      />
    </SectionCard>
  );
}
