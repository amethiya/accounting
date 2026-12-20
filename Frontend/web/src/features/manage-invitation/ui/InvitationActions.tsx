import type { Invitation } from '@books/shared';
import { useState } from 'react';

import { useInvalidateUsers } from '../../../entities/member/index.js';
import { resendInvitation, revokeInvitation } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface InvitationActionsProps {
  scope: UsersScope;
  invitation: Invitation;
}

/** Resend (`users.create`) and Revoke (`users.edit`) for a pending or expired invitation. Revoke confirms first. */
export function InvitationActions({ scope, invitation }: InvitationActionsProps) {
  const { t } = useUsersTranslation();
  const canResend = usePermission('users.create');
  const canRevoke = usePermission('users.edit');
  const invalidate = useInvalidateUsers();
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (invitation.status !== 'pending' && invitation.status !== 'expired') return null;

  async function resend() {
    setBusy(true);
    try {
      await resendInvitation(scope, invitation.id);
      toast({ tone: 'success', title: t('users:invitations.resendToast') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setBusy(false);
      void invalidate();
    }
  }

  async function revoke() {
    try {
      await revokeInvitation(scope, invitation.id);
      toast({ tone: 'success', title: t('users:invitations.revokeToast') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      void invalidate();
    }
  }

  return (
    <span className="flex flex-wrap gap-2">
      {canResend ? (
        <Button type="button" size="sm" variant="secondary" loading={busy} onClick={(e) => { e.stopPropagation(); void resend(); }}>
          {t('users:invitations.resend')}
        </Button>
      ) : null}
      {canRevoke ? (
        <>
          <Button type="button" size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setConfirmOpen(true); }}>
            {t('users:invitations.revoke')}
          </Button>
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            tone="danger"
            title={t('users:invitations.revokeTitle', { email: invitation.email })}
            description={t('users:invitations.revokeBody')}
            confirmLabel={t('users:invitations.revoke')}
            cancelLabel={t('common:actions.cancel')}
            onConfirm={revoke}
          />
        </>
      ) : null}
    </span>
  );
}
