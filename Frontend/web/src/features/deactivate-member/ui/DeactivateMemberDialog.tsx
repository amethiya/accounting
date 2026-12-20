import type { Member } from '@books/shared';

import { useInvalidateUsers } from '../../../entities/member/index.js';
import { deactivateMember } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../../shared/ui/index.js';

const ROW_FLASH_MS = 900;

export interface DeactivateMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: UsersScope;
  scopeName: string;
  member: Member;
  onChanged: (userId: string) => void;
}

/** Deactivate (T-0705 B): names the person, the scope they lose and the roles. Never offered for oneself (the caller hides it). */
export function DeactivateMemberDialog({ open, onOpenChange, scope, scopeName, member, onChanged }: DeactivateMemberDialogProps) {
  const { t } = useUsersTranslation();
  const invalidate = useInvalidateUsers();

  async function confirm() {
    try {
      await deactivateMember(scope, member.userId);
      toast({ tone: 'success', title: t('users:deactivate.toast', { name: member.fullName }) });
      onChanged(member.userId);
      // Let the row's highlight show before it leaves the list (D8).
      setTimeout(() => void invalidate(), ROW_FLASH_MS);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      void invalidate();
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone="danger"
      title={t('users:deactivate.title', { name: member.fullName })}
      description={
        <span className="flex flex-col gap-2">
          <span>{t('users:deactivate.body', { name: member.fullName, scope: scopeName })}</span>
          {member.roles.length > 0 ? (
            <span>{t('users:deactivate.roles', { roles: member.roles.map((role) => role.name).join(', ') })}</span>
          ) : null}
        </span>
      }
      confirmLabel={t('users:deactivate.confirm')}
      cancelLabel={t('common:actions.cancel')}
      onConfirm={confirm}
    />
  );
}
