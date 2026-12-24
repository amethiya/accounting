import type { Member } from '@books/shared';
import { useState } from 'react';

import { RolePicker, useInvalidateUsers } from '../../../entities/member/index.js';
import { setMemberRoles } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Drawer,
  FormActions,
  toast,
} from '../../../shared/ui/index.js';

export interface ChangeMemberRolesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: UsersScope;
  member: Member;
  onChanged: (userId: string) => void;
}

/** Replaces a member's roles with one `PUT` (T-0705 B). Roles the caller can't grant are shown disabled (D3). */
export function ChangeMemberRolesDialog({ open, onOpenChange, scope, member, onChanged }: ChangeMemberRolesDialogProps) {
  const { t } = useUsersTranslation();
  const invalidate = useInvalidateUsers();
  const [roleIds, setRoleIds] = useState<string[]>(member.roles.map((role) => role.roleId));
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await setMemberRoles(scope, member.userId, { roleIds });
      toast({ tone: 'success', title: t('users:changeRoles.toast', { name: member.fullName }) });
      onChanged(member.userId);
      void invalidate();
      onOpenChange(false);
    } catch (e) {
      setError(e);
      void invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      size="md"
      title={t('users:changeRoles.title', { name: member.fullName })}
      description={t('users:changeRoles.description')}
      footer={
        <FormActions
          sticky={false}
          start={
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
              {t('common:actions.cancel')}
            </Button>
          }
          end={
            <Button type="button" loading={busy} disabled={roleIds.length === 0} onClick={() => void save()}>
              {t('users:changeRoles.save')}
            </Button>
          }
        />
      }
    >
      <div className="flex flex-col gap-4">
        {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}
        <RolePicker scope={scope} value={roleIds} onChange={setRoleIds} />
      </div>
    </Drawer>
  );
}
