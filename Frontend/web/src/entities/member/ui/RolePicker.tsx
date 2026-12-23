import type { AssignableRole } from '@books/shared';

import type { UsersScope } from '../../../shared/api/users.js';
import { useUsersTranslation } from '../../../shared/i18n/index.js';
import { Alert, Checkbox, Skeleton } from '../../../shared/ui/index.js';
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
  const selected = new Set(value);
  function toggle(roleId: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(roleId);
    else next.delete(roleId);
    onChange([...next]);
  }
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface" {...aria}>
      {roles.map((role) => {
        const blocked = !role.assignable;
        return (
          <li key={role.roleId} className={selected.has(role.roleId) ? 'bg-primary-subtle px-4 py-3' : 'px-4 py-3'}>
            <Checkbox
              checked={selected.has(role.roleId)}
              disabled={disabled || (blocked && !selected.has(role.roleId))}
              onChange={(e) => toggle(role.roleId, e.target.checked)}
              label={role.name}
              hint={
                blocked
                  ? role.reason === 'NOT_OFFERED'
                    ? t('users:roles.notOffered')
                    : t('users:roles.exceeds')
                  : (role.description ?? undefined)
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
