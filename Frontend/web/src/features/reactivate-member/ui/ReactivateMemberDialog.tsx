import type { Member } from '@books/shared';
import { useState } from 'react';

import { RolePicker, useInvalidateUsers } from '../../../entities/member/index.js';
import { reactivateMember } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '../../../shared/ui/index.js';

export interface ReactivateMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: UsersScope;
  member: Member;
  onChanged: (userId: string) => void;
}

/** Reactivate (T-0705 B): the roles held before are preselected and editable; roles the server had to skip are reported. */
export function ReactivateMemberDialog({ open, onOpenChange, scope, member, onChanged }: ReactivateMemberDialogProps) {
  const { t } = useUsersTranslation();
  const invalidate = useInvalidateUsers();
  const [roleIds, setRoleIds] = useState<string[]>(member.previousRoles.map((role) => role.roleId));
  const [error, setError] = useState<unknown>(null);
  const [skipped, setSkipped] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const result = await reactivateMember(scope, member.userId, { roleIds });
      toast({ tone: 'success', title: t('users:reactivate.toast', { name: member.fullName }) });
      onChanged(member.userId);
      setTimeout(() => void invalidate(), 900);
      if (result.skippedRoleIds.length > 0) {
        // Say which roles did not come back before closing.
        setSkipped(result.skippedRoleIds);
        return;
      }
      onOpenChange(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const skippedNames = (skipped ?? []).map((id) => member.previousRoles.find((role) => role.roleId === id)?.name ?? id);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('users:reactivate.title', { name: member.fullName })}</DialogTitle>
          <DialogDescription>{t('users:reactivate.description')}</DialogDescription>
        </DialogHeader>
        {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}
        {skipped ? (
          <>
            <Alert
              tone="warning"
              title={t('users:reactivate.skipped.title', { count: skippedNames.length })}
              description={t('users:reactivate.skipped.body', { roles: skippedNames.join(', ') })}
            />
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                {t('common:actions.close')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <RolePicker scope={scope} value={roleIds} onChange={setRoleIds} />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
                {t('common:actions.cancel')}
              </Button>
              <Button type="button" loading={busy} disabled={roleIds.length === 0} onClick={() => void save()}>
                {t('users:reactivate.confirm')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
