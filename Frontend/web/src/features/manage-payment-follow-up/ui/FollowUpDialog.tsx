import { FOLLOW_UP_NOTE_MAX } from '@books/shared';
import type { FollowUpView, OutstandingSide } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useInvalidatePaymentTracking } from '../../../entities/payment-tracking/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createFollowUp, updateFollowUp } from '../../../shared/api/paymentTracking.js';
import { listMembers, usersKeys } from '../../../shared/api/users.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSession } from '../../../shared/hooks/useSession.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { FormDialog, toast } from '../../../shared/ui/index.js';

export interface FollowUpDialogProps {
  side: OutstandingSide;
  /** Adding: the party the follow-up is about. Editing: omit and pass `followUp`. */
  party?: { id: string; name: string };
  /** Editing an open follow-up (sends its `expectedVersion`). */
  followUp?: FollowUpView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Add or edit an in-app follow-up (T-1727 D3): "call Sharma on Friday". Assigned to the user by default; people who can list
 * the company's users may pick a colleague (the server checks the assignee can see reports in this company).
 */
export function FollowUpDialog({ side, party, followUp, open, onOpenChange }: FollowUpDialogProps) {
  const { t } = useAppTranslation('reports');
  const { user, activeCompanyId } = useSession();
  const canListMembers = usePermission('users.view');
  const invalidate = useInvalidatePaymentTracking();
  const editing = followUp !== undefined;
  const partyId = followUp?.partyId ?? party?.id ?? '';
  const partyName = followUp?.partyName ?? party?.name ?? '';

  const members = useQuery({
    queryKey: [...usersKeys.members({ kind: 'company', companyId: activeCompanyId ?? '' }, { pageSize: 100 }), 'followup-assignee'],
    queryFn: ({ signal }) => listMembers({ kind: 'company', companyId: activeCompanyId ?? '' }, { pageSize: 100 }, signal),
    enabled: open && canListMembers && activeCompanyId !== null,
    staleTime: 60_000,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: async (values: { dueOn: string; note: string; assignedTo: string }) =>
      followUp ? updateFollowUp(side, followUp.id, { ...values, expectedVersion: followUp.version }) : createFollowUp(side, { partyId, ...values }),
  });

  const memberOptions = (() => {
    const base = (members.data?.data ?? [])
      .filter((m) => m.memberStatus === 'active')
      .map((m) => ({ value: m.userId, label: m.isSelf ? t('followUps.dialog.meOption', { name: m.fullName }) : m.fullName }));
    const mine = user && !base.some((o) => o.value === user.id) ? [{ value: user.id, label: t('followUps.dialog.meOption', { name: user.fullName }) }] : [];
    const current = followUp && !base.some((o) => o.value === followUp.assignedTo.userId) && followUp.assignedTo.userId !== user?.id
      ? [{ value: followUp.assignedTo.userId, label: followUp.assignedTo.fullName }]
      : [];
    return [...mine, ...current, ...base];
  })();

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? t('followUps.dialog.editTitle') : t('followUps.dialog.addTitle')}
      description={t('followUps.dialog.description', { party: partyName })}
      submitLabel={editing ? t('followUps.dialog.save') : t('followUps.dialog.add')}
      initialValues={{ dueOn: followUp?.dueOn ?? todayIso(), note: followUp?.note ?? '', assignedTo: followUp?.assignedTo.userId ?? user?.id ?? '' }}
      onSubmit={async (_, { values }) => {
        try {
          await mutation.mutateAsync({ ...values, note: values.note.trim() });
        } catch (error) {
          // Someone else changed it: the list behind the dialog fetches the newer one.
          if (error instanceof ApiError && error.reason === 'PAYMENT_FOLLOW_UP_VERSION_CONFLICT') void invalidate();
          throw error;
        }
        toast({ tone: 'success', title: editing ? t('followUps.dialog.updated') : t('followUps.dialog.added') });
        void invalidate();
        onOpenChange(false);
      }}
      fields={[
        { name: 'dueOn', type: 'date', label: t('followUps.dialog.dueOn'), required: t('followUps.dialog.dueRequired') },
        {
          name: 'note',
          type: 'textarea',
          rows: 4,
          label: t('followUps.dialog.note'),
          placeholder: t('followUps.dialog.notePlaceholder'),
          hint: ({ note }) => t('followUps.dialog.noteHint', { count: note.length, max: FOLLOW_UP_NOTE_MAX }),
          required: t('followUps.dialog.noteRequired'),
          validation: { maxLength: FOLLOW_UP_NOTE_MAX },
        },
        { name: 'assignedTo', type: 'select', label: t('followUps.dialog.assignee'), required: true, options: memberOptions, disabled: memberOptions.length <= 1 },
      ]}
    />
  );
}
