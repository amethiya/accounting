import type { Invitation, Member } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';

import { PersonDrawer } from './PersonDrawer.js';
import { useInvalidatePeople, usePendingInvitations, useTeamMembers } from '../../entities/person/index.js';
import { deactivateMember, reactivateMember, resendInvitation, revokeInvitation } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Alert, Button, CardSkeleton, ConfirmDialog, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

type Confirming = { kind: 'deactivate'; member: Member } | { kind: 'revoke'; invitation: Invitation };

const roleNames = (roles: { name: string }[]) => roles.map((role) => role.name).join(', ');

export interface PeopleCardProps {
  /** Whose people: see `shared/api/people.ts`. */
  team: string;
  title: string;
  description: string;
  /** What losing access means here, asked before removing someone. */
  removeBody: string;
  /** Nobody changes their own roles in this team (the platform's rule). */
  ownRolesLocked?: boolean;
  /** Something outside this card depends on the team (a partner's set-up steps). */
  onChanged?: () => void;
}

/** Who works in a team, and who was invited but has not joined yet: a partner's people (M44) or the platform's staff (M45). */
export function PeopleCard({ team, title, description, removeBody, ownRolesLocked = false, onChanged }: PeopleCardProps) {
  const { t } = useAppTranslation(['people', 'common']);
  const canInvite = usePermission('users.create');
  const canEdit = usePermission('users.edit');
  const members = useTeamMembers(team);
  const invitations = usePendingInvitations(team);
  const invalidate = useInvalidatePeople();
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
      onChanged?.();
    },
  });

  const confirm = () => {
    if (confirming?.kind === 'deactivate') {
      const { userId, fullName } = confirming.member;
      act.mutate({ run: () => deactivateMember(team, userId), done: t('people:deactivated', { name: fullName }) });
    } else if (confirming) {
      const { id } = confirming.invitation;
      act.mutate({ run: () => revokeInvitation(team, id), done: t('people:revoked') });
    }
  };

  const loadError = members.error ?? invitations.error;
  return (
    <SectionCard
      title={title}
      description={description}
      {...(canInvite
        ? {
            actions: (
              <Button type="button" size="sm" onClick={() => setDrawer({})}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {t('people:invite')}
              </Button>
            ),
          }
        : {})}
    >
      {loadError ? <Alert tone="danger" title={translateApiError(loadError)} /> : null}
      {members.isPending || invitations.isPending ? <CardSkeleton className="h-20" /> : null}
      {members.data?.length === 0 && invitations.data?.length === 0 ? <p className="text-sm text-text-muted">{t('people:empty')}</p> : null}
      <ul className="flex flex-col divide-y divide-border">
        {(members.data ?? []).map((member) => {
          const active = member.memberStatus === 'active';
          return (
            <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                  {member.fullName}
                  {member.isSelf ? <StatusChip size="sm" tone="info">{t('people:you')}</StatusChip> : null}
                  {active ? null : <StatusChip size="sm" tone="neutral">{t('people:noAccess')}</StatusChip>}
                </p>
                <p className="break-all text-xs text-text-muted">{member.email}</p>
                {active ? <p className="text-xs text-text-muted">{roleNames(member.roles)}</p> : null}
              </div>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  {active && !(ownRolesLocked && member.isSelf) ? (
                    <Button type="button" size="sm" variant="secondary" onClick={() => setDrawer({ member })}>
                      {t('people:changeRoles')}
                    </Button>
                  ) : null}
                  {active && !member.isSelf ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ kind: 'deactivate', member })}>
                      {t('people:deactivate')}
                    </Button>
                  ) : null}
                  {active ? null : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ run: () => reactivateMember(team, member.userId), done: t('people:reactivated', { name: member.fullName }) })}
                    >
                      {t('people:reactivate')}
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
                  {invitation.status === 'expired' ? t('people:expired') : t('people:waiting')}
                </StatusChip>
              </p>
              <p className="break-all text-xs text-text-muted">{invitation.email}</p>
              <p className="text-xs text-text-muted">{t('people:sent', { date: formatDate(invitation.lastSentAt), roles: roleNames(invitation.roles) })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canInvite ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ run: () => resendInvitation(team, invitation.id), done: t('people:resent') })}
                >
                  {t('people:resend')}
                </Button>
              ) : null}
              {canEdit ? (
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ kind: 'revoke', invitation })}>
                  {t('people:revoke')}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {drawer ? <PersonDrawer team={team} {...drawer} {...(onChanged ? { onChanged } : {})} onClose={() => setDrawer(null)} /> : null}
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        tone="danger"
        title={
          confirming?.kind === 'revoke'
            ? t('people:revokeTitle', { email: confirming.invitation.email })
            : t('people:deactivateTitle', { name: confirming?.member.fullName ?? '' })
        }
        description={confirming?.kind === 'revoke' ? t('people:revokeBody') : removeBody}
        confirmLabel={confirming?.kind === 'revoke' ? t('people:revoke') : t('people:deactivate')}
        cancelLabel={t('common:actions.cancel')}
        pending={act.isPending}
        onConfirm={confirm}
      />
    </SectionCard>
  );
}
