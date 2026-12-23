import type { SignOffDetailView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MessageSquareWarning, RefreshCw, Signature } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { SignOffFigures, SignOffStatusChip, useInvalidateSignOffs, useSignOff, useSignOffLabel } from '../../entities/sign-off/index.js';
import { AskSignOffDialog } from '../../features/ask-sign-off/index.js';
import type { AskSignOffStart } from '../../features/ask-sign-off/index.js';
import { approveSignOff, askSignOffChanges, cancelSignOff } from '../../shared/api/signOffs.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { Alert, ApiErrorState, Button, Checkbox, ConfirmDialog, PageHeader, ReasonDialog, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';

export interface SignOffDetailProps {
  companyId: string;
  id: string;
  breadcrumbs: ReactNode;
  /** Opens the request that replaces this one. */
  onSent: (sent: SignOffDetailView) => void;
}

/** What happened to it, in one sentence a customer understands. */
function Outcome({ signOff: s }: { signOff: SignOffDetailView }) {
  const { t } = useAppTranslation('signOff');
  const who = { name: s.decidedByName ?? '', when: s.decidedAt ? formatDateTime(s.decidedAt) : '', ended: s.endedAt ? formatDate(s.endedAt) : '' };
  if (s.status === 'approved') return <Alert tone="success" title={t('outcome.approved', who)} description={t('outcome.approvedHint')} />;
  if (s.status === 'changes_asked') return <Alert tone="warning" title={t('outcome.changes_asked', who)} description={s.decisionNote} />;
  if (s.status === 'outdated') return <Alert tone="danger" title={t(s.approvalVoid ? 'outcome.void' : 'outcome.outdated', who)} description={t('outcome.outdatedHint')} />;
  if (s.status === 'cancelled') return <Alert tone="info" title={t('outcome.cancelled', who)} />;
  return null;
}

/**
 * One set of figures and the answer to it. The customer ticks that they read them and approves, or says what is wrong.
 * The accountant sees the answer, and sends new figures when the old ones no longer count.
 */
export function SignOffDetail({ companyId, id, breadcrumbs, onSent }: SignOffDetailProps) {
  const { t } = useAppTranslation(['signOff', 'common']);
  const labelOf = useSignOffLabel();
  const query = useSignOff(companyId, id);
  const invalidate = useInvalidateSignOffs();
  const [checked, setChecked] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [asking, setAsking] = useState<AskSignOffStart | null>(null);
  const approve = useMutation({ mutationFn: () => approveSignOff(companyId, id), onSettled: () => invalidate() });
  const cancel = useMutation({ mutationFn: () => cancelSignOff(companyId, id), onSettled: () => invalidate() });
  const s = query.data;

  if (!s) {
    return (
      <>
        <PageHeader icon={Signature} breadcrumbs={breadcrumbs} title={t('signOff:title')} />
        {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('signOff:what')} /> : <Skeleton className="h-96 w-full" />}
      </>
    );
  }

  async function sayYes() {
    try {
      await approve.mutateAsync();
      toast({ tone: 'success', title: t('signOff:decide.approved') });
    } catch {
      setChecked(false); // Read again above: when the figures changed, the page now says so.
    }
  }
  async function takeBack() {
    try {
      await cancel.mutateAsync();
      toast({ tone: 'success', title: t('signOff:cancel.done') });
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    setCancelling(false);
  }

  return (
    <>
      <PageHeader
        icon={Signature}
        breadcrumbs={breadcrumbs}
        title={labelOf(s)}
        description={s.company.name}
        meta={<SignOffStatusChip status={s.status} />}
        primaryAction={
          s.can.askAgain ? (
            <Button type="button" onClick={() => setAsking({ company: s.company, kind: s.kind, period: s.period })}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              {t('signOff:ask.again')}
            </Button>
          ) : s.can.cancel ? (
            <Button type="button" variant="secondary" onClick={() => setCancelling(true)}>
              {t('signOff:cancel.open')}
            </Button>
          ) : undefined
        }
      />
      <Outcome signOff={s} />
      <SectionCard title={t('signOff:from', { firm: s.firmName })} description={t('signOff:sentBy', { name: s.requestedByName, when: formatDateTime(s.requestedAt) })}>
        <div className="flex flex-col gap-2 text-sm text-text">
          {s.message ? <p className="whitespace-pre-wrap break-words">{s.message}</p> : null}
          <p className="text-text-muted">{t('signOff:covers', { from: formatDate(s.dateFrom), to: formatDate(s.dateTo) })}</p>
          {s.dueOn && s.status === 'waiting' ? <p className="font-medium">{t('signOff:answerBy', { date: formatDate(s.dueOn) })}</p> : null}
        </div>
      </SectionCard>
      <SignOffFigures figures={s.figures} />
      {s.can.decide ? (
        <SectionCard title={t('signOff:decide.title')} description={t('signOff:decide.description')} className="border-primary">
          <div className="flex flex-col gap-4">
            <Checkbox label={t('signOff:decide.checked')} checked={checked} disabled={approve.isPending} onChange={(e) => setChecked(e.target.checked)} />
            {approve.isError ? <Alert tone="danger" title={translateApiError(approve.error)} /> : null}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" loading={approve.isPending} disabled={!checked} onClick={() => void sayYes()}>
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                {t('signOff:decide.approve')}
              </Button>
              <Button type="button" variant="outline" disabled={approve.isPending} onClick={() => setWrong(true)}>
                <MessageSquareWarning aria-hidden="true" className="h-4 w-4" />
                {t('signOff:decide.wrong')}
              </Button>
            </div>
          </div>
        </SectionCard>
      ) : null}
      <ReasonDialog
        open={wrong}
        onOpenChange={setWrong}
        title={t('signOff:changes.title')}
        description={t('signOff:changes.description', { firm: s.firmName })}
        reasonLabel={t('signOff:changes.label')}
        confirmLabel={t('signOff:changes.submit')}
        cancelLabel={t('common:actions.cancel')}
        minLength={3}
        onSubmit={async (note) => {
          await askSignOffChanges(companyId, id, note);
          setWrong(false);
          toast({ tone: 'success', title: t('signOff:changes.done') });
          await invalidate();
        }}
      />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={t('signOff:cancel.title')}
        description={t('signOff:cancel.description')}
        confirmLabel={t('signOff:cancel.open')}
        cancelLabel={t('signOff:cancel.keep')}
        pending={cancel.isPending}
        onConfirm={() => void takeBack()}
      />
      <AskSignOffDialog start={asking} onClose={() => setAsking(null)} onSent={onSent} />
    </>
  );
}
