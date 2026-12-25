import { emailToLoginId } from '@books/shared';
import type { AdminUser } from '@books/shared';
import { SearchX, Users } from 'lucide-react';
import { useMemo, useState } from 'react';

import { LoadFailed } from './LoadFailed.js';
import { UserDrawer } from './UserDrawer.js';
import { UserStateChip, useAllUsers } from '../../entities/customer/index.js';
import type { UserFilters } from '../../shared/api/index.js';
import type { ListControls } from '../../shared/hooks/useListControls.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatRelative } from '../../shared/lib/retention-format.js';
import { DataTable, EmptyState } from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

/** People with a sign-in; a row opens the person. */
export function UserTable({ list, filters = {}, onFirmPage = false, toolbar }: { list: ListControls; filters?: Pick<UserFilters, 'kind' | 'state' | 'firmId'>; onFirmPage?: boolean; toolbar?: Pick<DataTableProps<AdminUser>, 'filters' | 'toolbarStart'> }) {
  const { t, i18n } = useAppTranslation('customers');
  const { firmId } = filters;
  const query = useAllUsers({ ...list.params, ...filters }, true);
  const [open, setOpen] = useState<AdminUser | null>(null);
  const columns = useMemo<DataTableProps<AdminUser>['columns']>(
    () => [
      {
        id: 'name',
        header: t('users.name'),
        meta: { mobile: 'title', sortKey: 'name' },
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-medium text-text">{row.original.fullName}</span>
            <span className="break-all text-xs text-text-muted">{emailToLoginId(row.original.email)}</span>
          </span>
        ),
      },
      {
        id: 'works',
        header: t(onFirmPage ? 'users.role' : 'users.worksAt'),
        meta: { mobile: 'subtitle' },
        cell: ({ row }) => {
          const { kind, places, placeCount } = row.original;
          // On a firm's page the firm is known; what the person does there is not.
          if (onFirmPage) return places.find((p) => p.scopeId === firmId)?.roles.join(', ') ?? '';
          const first = places[0];
          const more = placeCount - 1;
          return (
            <span className="flex min-w-0 flex-col">
              <span>{first ? (first.name ?? t('users.platform')) : t('users.nowhere')}{more > 0 ? ` ${t('users.more', { count: more })}` : ''}</span>
              <span className="text-xs text-text-muted">{t(`userKind.${kind}`)}</span>
            </span>
          );
        },
      },
      {
        id: 'lastLogin',
        header: t('users.lastSignIn'),
        meta: { kind: 'date', mobile: 'detail', sortKey: 'lastLogin' },
        cell: ({ row }) => (row.original.lastLoginAt ? formatRelative(row.original.lastLoginAt, i18n.language) : <span className="text-text-muted">{t('never')}</span>),
      },
      { id: 'state', header: t('users.state'), meta: { kind: 'status', mobile: 'detail' }, cell: ({ row }) => <UserStateChip state={row.original.state} /> },
    ],
    [t, i18n.language, onFirmPage, firmId],
  );
  const filtered = Boolean(list.params.search ?? filters.kind ?? filters.state);
  return (
    <>
        <DataTable<AdminUser>
          tableId={onFirmPage ? 'admin-firm-users' : 'admin-users'}
          columns={columns}
        {...list.table(query, t('users.search'), <LoadFailed query={query} />)}
        {...toolbar}
          getRowId={(u) => u.id}
          onRowClick={setOpen}
          maxHeight="none"
          emptyState={
            filtered ? <EmptyState variant="search" icon={SearchX} title={t('noMatch')} description={t('noMatchHint')} /> : <EmptyState variant="inline" icon={Users} title={t(onFirmPage ? 'users.firmEmpty' : 'users.empty')} />
          }
        />
      {open ? <UserDrawer user={open} onChange={setOpen} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
