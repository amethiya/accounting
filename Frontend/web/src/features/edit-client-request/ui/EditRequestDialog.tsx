import { CLIENT_REQUEST_PRIORITIES, CLIENT_REQUEST_TITLE_MAX, CLIENT_REQUEST_TITLE_MIN } from '@books/shared';
import type { ClientRequestPriority, ClientRequestSummaryView, UpdateClientRequestBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { isRequestChangedError, useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { updateClientRequest } from '../../../shared/api/client-requests.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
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
  toast,
} from '../../../shared/ui/index.js';

export interface EditRequestDialogProps {
  request: Pick<ClientRequestSummaryView, 'id' | 'title' | 'dueOn' | 'priority' | 'version'>;
  companyId?: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Edit a request's title, due date and priority (T-1811 D7). Only what changed is sent, with the version being edited. */
export function EditRequestDialog({ request, companyId, open, onOpenChange }: EditRequestDialogProps) {
  const { t } = useRequestsTranslation();
  const invalidate = useInvalidateClientRequests(companyId);
  const [title, setTitle] = useState(request.title);
  const [dueOn, setDueOn] = useState(request.dueOn ?? '');
  const [priority, setPriority] = useState<ClientRequestPriority>(request.priority);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(request.title);
    setDueOn(request.dueOn ?? '');
    setPriority(request.priority);
    setShowProblems(false);
    setError(null);
    setConflict(false);
  }, [open, request.title, request.dueOn, request.priority]);

  const mutation = useMutation({ mutationFn: (body: UpdateClientRequestBody) => updateClientRequest(request.id, body, companyId) });
  const busy = mutation.isPending;

  const trimmed = title.trim();
  const titleOk = trimmed.length >= CLIENT_REQUEST_TITLE_MIN && trimmed.length <= CLIENT_REQUEST_TITLE_MAX;
  const dueChanged = dueOn !== (request.dueOn ?? '');
  const dueOk = dueOn === '' || isIsoDate(dueOn);
  // A date already on the request may stay; a new date may not be in the past (the server checks too).
  const duePast = dueChanged && dueOn !== '' && dueOn < todayIso();

  async function submit() {
    setShowProblems(true);
    setError(null);
    if (!titleOk || !dueOk || duePast) return;
    const body: UpdateClientRequestBody = {
      expectedVersion: request.version,
      ...(trimmed !== request.title ? { title: trimmed } : {}),
      ...(dueChanged ? { dueOn: dueOn === '' ? null : dueOn } : {}),
      ...(priority !== request.priority ? { priority } : {}),
    };
    if (body.title === undefined && body.dueOn === undefined && body.priority === undefined) {
      onOpenChange(false);
      return;
    }
    try {
      await mutation.mutateAsync(body);
    } catch (e) {
      if (isRequestChangedError(e)) {
        setConflict(true);
        return;
      }
      setError(translateApiError(e));
      return;
    }
    toast({ tone: 'success', title: t('requests:edit.done') });
    await invalidate();
    onOpenChange(false);
  }

  const priorityOptions = CLIENT_REQUEST_PRIORITIES.map((value) => ({ value, label: t(`requests:priority.${value}`) }));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('requests:edit.title')}</DialogTitle>
          <DialogDescription>{t('requests:edit.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('requests:edit.titleLabel')} required {...(showProblems && !titleOk ? { error: t('requests:edit.titleInvalid', { min: CLIENT_REQUEST_TITLE_MIN, max: CLIENT_REQUEST_TITLE_MAX }) } : {})}>
            <Input value={title} maxLength={CLIENT_REQUEST_TITLE_MAX} disabled={busy || conflict} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField
            label={t('requests:edit.dueLabel')}
            hint={t('requests:edit.dueHint')}
            {...(showProblems && (duePast || !dueOk) ? { error: t('requests:edit.duePast') } : {})}
          >
            <Input type="date" value={dueOn} min={todayIso()} disabled={busy || conflict} onChange={(e) => setDueOn(e.target.value)} className="sm:w-48" />
          </FormField>
          <FormField label={t('requests:edit.priorityLabel')}>
            <Select value={priority} options={priorityOptions} disabled={busy || conflict} onValueChange={(v) => setPriority(v as ClientRequestPriority)} />
          </FormField>
          {conflict ? (
            <Alert
              tone="warning"
              title={t('requests:transition.conflict')}
              description={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void invalidate();
                    onOpenChange(false);
                  }}
                >
                  {t('requests:transition.reload')}
                </Button>
              }
            />
          ) : null}
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('requests:transition.back')}
          </Button>
          <Button type="button" loading={busy} disabled={conflict} onClick={() => void submit()}>
            {t('requests:edit.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
