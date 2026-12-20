import { FOLLOW_UP_NOTE_MAX } from '@books/shared';
import type { FollowUpView, OutstandingSide } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useInvalidatePaymentTracking } from '../../../entities/payment-tracking/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createFollowUp, updateFollowUp } from '../../../shared/api/paymentTracking.js';
import { listMembers, usersKeys } from '../../../shared/api/users.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSession } from '../../../shared/hooks/useSession.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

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

  const [dueOn, setDueOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState(user?.id ?? '');
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const members = useQuery({
    queryKey: [...usersKeys.members({ kind: 'company', companyId: activeCompanyId ?? '' }, { pageSize: 100 }), 'followup-assignee'],
    queryFn: ({ signal }) => listMembers({ kind: 'company', companyId: activeCompanyId ?? '' }, { pageSize: 100 }, signal),
    enabled: open && canListMembers && activeCompanyId !== null,
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (!open) return;
    setDueOn(followUp?.dueOn ?? todayIso());
    setNote(followUp?.note ?? '');
    setAssignee(followUp?.assignedTo.userId ?? user?.id ?? '');
    setShowProblems(false);
    setError(null);
    setConflict(false);
  }, [open, followUp, user?.id]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (followUp) return updateFollowUp(side, followUp.id, { dueOn, note: note.trim(), assignedTo: assignee, expectedVersion: followUp.version });
      return createFollowUp(side, { partyId, dueOn, note: note.trim(), assignedTo: assignee });
    },
  });
  const busy = mutation.isPending;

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

  async function submit() {
    setShowProblems(true);
    setError(null);
    if (!isIsoDate(dueOn) || note.trim() === '' || assignee === '') return;
    try {
      await mutation.mutateAsync();
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'PAYMENT_FOLLOW_UP_VERSION_CONFLICT') {
        setConflict(true);
        void invalidate();
        return;
      }
      setError(translateApiError(e));
      return;
    }
    toast({ tone: 'success', title: editing ? t('followUps.dialog.updated') : t('followUps.dialog.added') });
    void invalidate();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{editing ? t('followUps.dialog.editTitle') : t('followUps.dialog.addTitle')}</DialogTitle>
          <DialogDescription>{t('followUps.dialog.description', { party: partyName })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('followUps.dialog.dueOn')} required {...(showProblems && !isIsoDate(dueOn) ? { error: t('followUps.dialog.dueRequired') } : {})}>
            <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className="sm:w-48" />
          </FormField>
          <FormField
            label={t('followUps.dialog.note')}
            required
            hint={t('followUps.dialog.noteHint', { count: note.length, max: FOLLOW_UP_NOTE_MAX })}
            {...(showProblems && note.trim() === '' ? { error: t('followUps.dialog.noteRequired') } : {})}
          >
            <Textarea rows={4} maxLength={FOLLOW_UP_NOTE_MAX} value={note} placeholder={t('followUps.dialog.notePlaceholder')} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          <FormField label={t('followUps.dialog.assignee')} required>
            <Select value={assignee} onValueChange={setAssignee} options={memberOptions} disabled={memberOptions.length <= 1} />
          </FormField>
          {conflict ? <Alert tone="warning" title={t('followUps.dialog.conflict')} /> : null}
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('followUps.dialog.cancel')}
          </Button>
          <Button type="button" disabled={busy || conflict} onClick={() => void submit()}>
            {editing ? t('followUps.dialog.save') : t('followUps.dialog.add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
