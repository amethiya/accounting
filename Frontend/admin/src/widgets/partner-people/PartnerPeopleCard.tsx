import type { Invitation, Member } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';

import { PersonDrawer } from './PersonDrawer.js';
import { useInvalidatePartners, usePartnerInvitations, usePartnerMembers } from '../../entities/partner/index.js';
import { deactivatePartnerMember, reactivatePartnerMember, resendPartnerInvitation, revokePartnerInvitation } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Button, ConfirmDialog, SectionCard, Skeleton, StatusChip, toast } from '../../shared/ui/index.js';

type Confirming = { kind: 'deactivate'; member: Member } | { kind: 'revoke'; invitation: Invitation };

const roleNames = (roles: { name: string }[]) => roles.map((role) => role.name).join(', ');

/** Who works at the partner, and who was invited but has not joined yet (M44). */
export function PartnerPeopleCard({ partnerId, partnerName }: { partnerId: string; partnerName: string }) {
  const { t } = useAppTranslation(['partners', 'common']);
  const canInvite = usePermission('users.create');
  const canEdit = usePermission('users.edit');
  const members = usePartnerMembers(partnerId);
  const invitations = usePartnerInvitations(partnerId);
  const invalidate = useInvalidatePartners();
  const [drawer, setDrawer] = useState<{ member?: Member } | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);

  const act = useMutation({
    mutationFn: async (action: { run: () => Promise<void>; done: string }) => {
      await action.run();
      return action.done;
    },
    onSuccess: (done) => toast({ tone: 'success', title: done }),
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
    onSettled: () => {
      setConfirming(null);
      void invalidate();
    },
  });

  const confirm = () => {
    if (confirming?.kind === 'deactivate') {
      const { userId, fullName } = confirming.member;
      act.mutate({ run: () => deactivatePartnerMember(partnerId, userId), done: t('partners:people.deactivated', { name: fullName }) });
    } else if (confirming) {
      const { id } = confirming.invitation;
      act.mutate({ run: () => revokePartnerInvitation(partnerId, id), done: t('partners:people.revoked') });
    }
  };

  const loadError = members.error ?? invitations.error;
  return (
    <SectionCard
      title={t('partners:people.title')}
      description={t('partners:people.description')}
      {...(canInvite
        ? {
            actions: (
              <Button type="button" size="sm" onClick={() => setDrawer({})}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {t('partners:people.invite')}
              </Button>
            ),
          }
        : {})}
    >
      {loadError ? <Alert tone="danger" title={translateApiError(loadError)} /> : null}
      {members.isPending || invitations.isPending ? <Skeleton className="h-20 w-full" /> : null}
      {members.data?.length === 0 && invitations.data?.length === 0 ? <p className="text-sm text-text-muted">{t('partners:people.empty')}</p> : null}
      <ul className="flex flex-col divide-y divide-border">
        {(members.data ?? []).map((member) => {
          const active = member.memberStatus === 'active';
          return (
            <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                  {member.fullName}
                  {member.isSelf ? <StatusChip size="sm" tone="info">{t('partners:people.you')}</StatusChip> : null}
                  {active ? null : <StatusChip size="sm" tone="neutral">{t('partners:people.noAccess')}</StatusChip>}
                </p>
                <p className="break-all text-xs text-text-muted">{member.email}</p>
                {active ? <p className="text-xs text-text-muted">{roleNames(member.roles)}</p> : null}
              </div>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  {active ? (
                    <Button type="button" size="sm" variant="secondary" onClick={() => setDrawer({ member })}>
                      {t('partners:people.changeRoles')}
                    </Button>
                  ) : null}
                  {active && !member.isSelf ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ kind: 'deactivate', member })}>
                      {t('partners:people.deactivate')}
                    </Button>
                  ) : null}
                  {active ? null : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ run: () => reactivatePartnerMember(partnerId, member.userId), done: t('partners:people.reactivated', { name: member.fullName }) })}
                    >
                      {t('partners:people.reactivate')}
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
        {(invitations.data ?? []).map((invitation) => (
          <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                {invitation.fullName}
                <StatusChip size="sm" tone="warning">
                  {invitation.status === 'expired' ? t('partners:people.expired') : t('partners:people.waiting')}
                </StatusChip>
              </p>
              <p className="break-all text-xs text-text-muted">{invitation.email}</p>
              <p className="text-xs text-text-muted">{t('partners:people.sent', { date: formatDate(invitation.lastSentAt), roles: roleNames(invitation.roles) })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canInvite ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ run: () => resendPartnerInvitation(partnerId, invitation.id), done: t('partners:people.resent') })}
                >
                  {t('partners:people.resend')}
                </Button>
              ) : null}
              {canEdit ? (
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ kind: 'revoke', invitation })}>
                  {t('partners:people.revoke')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {drawer ? <PersonDrawer partnerId={partnerId} {...drawer} onClose={() => setDrawer(null)} /> : null}
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        tone="danger"
        title={
          confirming?.kind === 'revoke'
            ? t('partners:people.revokeTitle', { email: confirming.invitation.email })
            : t('partners:people.deactivateTitle', { name: confirming?.member.fullName ?? '' })
        }
        description={confirming?.kind === 'revoke' ? t('partners:people.revokeBody') : t('partners:people.deactivateBody', { partner: partnerName })}
        confirmLabel={confirming?.kind === 'revoke' ? t('partners:people.revoke') : t('partners:people.deactivate')}
        cancelLabel={t('common:actions.cancel')}
        pending={act.isPending}
        onConfirm={confirm}
      />
    </SectionCard>
  );
}
