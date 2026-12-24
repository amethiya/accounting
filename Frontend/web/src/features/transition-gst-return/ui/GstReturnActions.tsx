import { GST_RETURN_REASON_MIN } from '@books/shared';
import type { GstReturnPeriodView } from '@books/shared';
import { CheckCircle2, FileCheck2, RotateCcw, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { FileReturnDialog } from './FileReturnDialog.js';
import { useGstReturnPeriod, useTransitionGstReturn } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface GstReturnActionsProps {
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  /** `primary` is the one next step (prepare, or mark as filed); `secondary` the rest (back to open, reopen); `all` both. */
  which?: 'primary' | 'secondary' | 'all';
  size?: 'sm' | 'md';
}

/**
 * The status transitions of one return (T-1914 D4, Q-GST-17 A / Q-GST-28 A): Open -> Mark as prepared (`gst.edit`);
 * Prepared -> Mark as filed (`gst.approve`) or Back to open (`gst.edit`); Filed -> Reopen (`gst.approve`, a written reason).
 * A control the user may not use is not rendered (fail-closed); the server decides on every call. Nothing is filed on the portal.
 */
export function GstReturnActions({ returnType, period, which = 'all', size = 'md' }: GstReturnActionsProps) {
  const { t } = useGstTranslation();
  const canEdit = usePermission('gst.edit');
  const canApprove = usePermission('gst.approve');
  const query = useGstReturnPeriod(returnType, period);
  const mutation = useTransitionGstReturn(returnType, period);
  const [fileOpen, setFileOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [unprepareOpen, setUnprepareOpen] = useState(false);

  const view: GstReturnPeriodView | undefined = query.data;
  if (!view) return null;
  const expectedVersion = view.version;
  const type = returnType === 'gstr1' ? 'GSTR-1' : 'GSTR-3B';

  async function prepare() {
    try {
      await mutation.mutateAsync({ action: 'prepare', body: { expectedVersion } });
      toast({ tone: 'success', title: t('gst:returnStatus.toast.prepared', { type }) });
    } catch (error) {
      toast({
        tone: 'danger',
        title: t('gst:returnStatus.toast.failed'),
        description: translateApiError(error),
      });
    }
  }

  async function unprepare() {
    try {
      await mutation.mutateAsync({ action: 'unprepare', body: { expectedVersion } });
      setUnprepareOpen(false);
      toast({ tone: 'success', title: t('gst:returnStatus.toast.unprepared', { type }) });
    } catch (error) {
      setUnprepareOpen(false);
      toast({ tone: 'danger', title: t('gst:returnStatus.toast.failed'), description: translateApiError(error) });
    }
  }

  const primary = which !== 'secondary';
  const secondary = which !== 'primary';

  return (
    <>
      {primary && view.status === 'open' && canEdit ? (
        <Button size={size} loading={mutation.isPending} onClick={() => void prepare()}>
          <CheckCircle2 aria-hidden="true" className="size-4" />
          {t('gst:returnStatus.prepare')}
        </Button>
      ) : null}
      {primary && view.status === 'prepared' && canApprove ? (
        <Button size={size} onClick={() => setFileOpen(true)}>
          <FileCheck2 aria-hidden="true" className="size-4" />
          {t('gst:returnStatus.file.button')}
        </Button>
      ) : null}
      {secondary && view.status === 'prepared' && canEdit ? (
        <Button size={size} variant="outline" onClick={() => setUnprepareOpen(true)}>
          <Undo2 aria-hidden="true" className="size-4" />
          {t('gst:returnStatus.unprepare')}
        </Button>
      ) : null}
      {secondary && view.status === 'filed' && canApprove ? (
        <Button size={size} variant="outline" className="border-danger text-danger hover:bg-danger-subtle" onClick={() => setReopenOpen(true)}>
          <RotateCcw aria-hidden="true" className="size-4" />
          {t('gst:returnStatus.reopen.button')}
        </Button>
      ) : null}

      <FileReturnDialog
        open={fileOpen}
        onOpenChange={setFileOpen}
        returnType={returnType}
        period={period}
        onReload={() => {
          setFileOpen(false);
          void query.refetch();
        }}
        onSubmit={async ({ filedOn, arn, note }) => {
          await mutation.mutateAsync({
            action: 'file',
            body: { expectedVersion, filedOn, ...(arn ? { arn } : {}), ...(note ? { note } : {}) },
          });
          toast({ tone: 'success', title: t('gst:returnStatus.toast.filed', { type }) });
        }}
      />

      <ConfirmDialog
        open={unprepareOpen}
        onOpenChange={setUnprepareOpen}
        title={t('gst:returnStatus.unprepareTitle', { type })}
        description={t('gst:returnStatus.unprepareBody')}
        confirmLabel={t('gst:returnStatus.unprepare')}
        pending={mutation.isPending}
        onConfirm={unprepare}
      />

      <ReasonDialog
        open={reopenOpen}
        onOpenChange={setReopenOpen}
        tone="danger"
        title={t('gst:returnStatus.reopen.title', { type })}
        description={t('gst:returnStatus.reopen.description')}
        reasonLabel={t('gst:returnStatus.reopen.reason', { min: GST_RETURN_REASON_MIN })}
        confirmLabel={t('gst:returnStatus.reopen.confirm')}
        cancelLabel={t('common:actions.cancel')}
        renderError={(error) =>
          error instanceof ApiError && error.reason === 'GST_RETURN_VERSION_CONFLICT' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setReopenOpen(false);
                void query.refetch();
              }}
            >
              {t('gst:returnStatus.reload')}
            </Button>
          ) : undefined
        }
        onSubmit={async (reason) => {
          if (reason.length < GST_RETURN_REASON_MIN) throw new ApiError(422, 'VALIDATION_FAILED', 'reason', undefined, { reason: 'GST_RETURN_REASON_REQUIRED' });
          await mutation.mutateAsync({ action: 'reopen', body: { expectedVersion, reason } });
          toast({ tone: 'success', title: t('gst:returnStatus.toast.reopened', { type }) });
        }}
      />
    </>
  );
}
