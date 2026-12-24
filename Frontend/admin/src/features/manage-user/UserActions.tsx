import type { AdminUser, AdminUserAction, AdminUserState } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateCustomers } from '../../entities/customer/index.js';
import { actOnUser } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../shared/ui/index.js';

/** Only what makes sense for the state the sign-in is in. */
const ACTIONS: Record<AdminUserState, AdminUserAction[]> = { active: ['sign-out', 'suspend'], invited: ['suspend'], locked: ['unlock', 'sign-out', 'suspend'], suspended: ['restore'] };
const VARIANT: Record<AdminUserAction, 'primary' | 'secondary' | 'outline'> = { unlock: 'primary', restore: 'primary', 'sign-out': 'secondary', suspend: 'outline' };

/** Stop, allow, unlock or sign out one person. The server decides who may. */
export function UserActions({ user, onDone }: { user: AdminUser; onDone: (user: AdminUser) => void }) {
  const { t } = useAppTranslation(['customers', 'common']);
  const invalidate = useInvalidateCustomers();
  const [asking, setAsking] = useState(false);
  const act = useMutation({
    mutationFn: (action: AdminUserAction) => actOnUser(user.id, action),
    onSuccess: (next, action) => {
      toast({ tone: 'success', title: t(`customers:user.done.${action}`, { name: user.fullName }) });
      onDone(next);
    },
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
    onSettled: () => {
      setAsking(false);
      void invalidate();
    },
  });
  if (!user.canManage) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {ACTIONS[user.state].map((action) => (
        <Button key={action} type="button" variant={VARIANT[action]} disabled={act.isPending} onClick={() => (action === 'suspend' ? setAsking(true) : act.mutate(action))}>
          {t(`customers:user.action.${action}`)}
        </Button>
      ))}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        tone="danger"
        title={t('customers:user.stopTitle', { name: user.fullName })}
        description={t('customers:user.stopBody')}
        confirmLabel={t('customers:user.action.suspend')}
        cancelLabel={t('common:actions.cancel')}
        pending={act.isPending}
        onConfirm={() => act.mutate('suspend')}
      />
    </div>
  );
}
