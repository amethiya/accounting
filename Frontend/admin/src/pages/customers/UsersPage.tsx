import { adminUserKind, adminUserState } from '@books/shared';
import type { AdminUserKind, AdminUserState } from '@books/shared';
import { UserSearch } from 'lucide-react';

import { PlatformOnly } from './PlatformOnly.js';
import { useUrlFilter } from './useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { FilterBar, PageContainer, PageHeader, SegmentedControl, Select } from '../../shared/ui/index.js';
import { UserTable, useListControls } from '../../widgets/customer-tables/index.js';

const ANY = 'any';
/** People without a workplace are rare; they are found by search. */
const KINDS = adminUserKind.options.filter((k) => k !== 'none');

/** `/users` (M46): find anyone with a sign-in, see where they work, and stop or allow their sign-in. */
export function UsersPage() {
  const { t } = useAppTranslation('customers');
  const list = useListControls();
  const [kind, setKind] = useUrlFilter<AdminUserKind>('kind', KINDS);
  const [state, setState] = useUrlFilter<AdminUserState>('state', adminUserState.options);
  return (
    <PlatformOnly permission="users.view" icon={UserSearch} title={t('users.title')}>
      <PageContainer width="wide">
        <PageHeader icon={UserSearch} title={t('users.title')} description={t('users.description')} />
        <FilterBar
          search={{ value: list.search, onChange: list.setSearch, placeholder: t('users.search') }}
          quick={
            <SegmentedControl
              aria-label={t('users.kindFilter')}
              value={kind ?? ANY}
              onValueChange={(v) => {
                setKind(KINDS.find((k) => k === v));
                list.firstPage();
              }}
              options={[{ value: ANY, label: t('all') }, ...KINDS.map((k) => ({ value: k, label: t(`userKind.${k}`) }))]}
            />
          }
        >
          <Select
            aria-label={t('users.state')}
            value={state ?? ANY}
            onValueChange={(v) => {
              setState(adminUserState.options.find((s) => s === v));
              list.firstPage();
            }}
            options={[{ value: ANY, label: t('all') }, ...adminUserState.options.map((s) => ({ value: s, label: t(`userState.${s}`) }))]}
          />
        </FilterBar>
        <UserTable list={list} filters={{ kind, state }} />
      </PageContainer>
    </PlatformOnly>
  );
}
