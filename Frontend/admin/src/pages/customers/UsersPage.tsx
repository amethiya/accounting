import { adminUserKind, adminUserState } from '@books/shared';
import type { AdminUserKind, AdminUserState } from '@books/shared';
import { UserSearch } from 'lucide-react';

import { PlatformOnly } from './PlatformOnly.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { useUrlFilter } from '../../shared/hooks/useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader, SegmentedControl } from '../../shared/ui/index.js';
import { UserTable } from '../../widgets/customer-tables/index.js';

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
        <UserTable
          list={list}
          filters={{ kind, state }}
          toolbar={{
            toolbarStart: (
              <SegmentedControl
                aria-label={t('users.kindFilter')}
                value={kind ?? ANY}
                onValueChange={(v) => {
                  setKind(KINDS.find((k) => k === v));
                  list.firstPage();
                }}
                options={[{ value: ANY, label: t('all') }, ...KINDS.map((k) => ({ value: k, label: t(`userKind.${k}`) }))]}
              />
            ),
            filters: {
              fields: [{ type: 'select', name: 'state', label: t('users.state'), placeholder: t('all'), options: adminUserState.options.map((s) => ({ value: s, label: t(`userState.${s}`) })) }],
              values: { state },
              onApply: (values) => {
                setState(adminUserState.options.find((s) => s === values.state));
                list.firstPage();
              },
            },
          }}
        />
      </PageContainer>
    </PlatformOnly>
  );
}
