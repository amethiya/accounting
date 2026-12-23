import type { AssignableRole } from '@books/shared';

import type { UsersScope } from '../../../shared/api/users.js';
import { useUsersTranslation } from '../../../shared/i18n/index.js';
import { Alert, MultiSelect, Skeleton } from '../../../shared/ui/index.js';
import { useAssignableRoles } from '../model/queries.js';

export interface RolePickerProps {
  scope: UsersScope;
  value: readonly string[];
  onChange: (roleIds: string[]) => void;
  /** Roles already held stay ticked even if they became non-assignable; they are shown but can't be removed by a stranger. */
  disabled?: boolean | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

/**
 * The role multi-select (T-0705 D3). A role the caller may not grant is listed but disabled, with
 * the reason beside it, so nobody wonders where it went. Role names and descriptions are data.
 */
export function RolePicker({ scope, value, onChange, disabled, ...aria }: RolePickerProps) {
  const { t } = useUsersTranslation();
  const query = useAssignableRoles(scope);
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  }
  if (query.isError) {
    return <Alert tone="danger" title={t('users:roles.loadError')} />;
  }
  const roles: AssignableRole[] = query.data;
  return (
    <MultiSelect
      {...aria}
      aria-label={t('users:roles.label')}
      addLabel={t('users:roles.add')}
      value={value}
      onValueChange={onChange}
      disabled={disabled ?? false}
      options={roles.map((role) => ({
        value: role.roleId,
        label: role.name,
        description: role.assignable
          ? (role.description ?? undefined)
          : t(role.reason === 'NOT_OFFERED' ? 'users:roles.notOffered' : 'users:roles.exceeds'),
        disabled: !role.assignable,
      }))}
    />
  );
}
