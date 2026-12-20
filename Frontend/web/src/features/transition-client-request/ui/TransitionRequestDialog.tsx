import { CLIENT_REQUEST_NOTE_MAX } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { isRequestChangedError, useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { transitionClientRequest } from '../../../shared/api/client-requests.js';
import type { ClientRequestTransition } from '../../../shared/api/client-requests.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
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
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

export interface TransitionRequestDialogProps {
  action: ClientRequestTransition;
  request: { id: string; title: string; version: number };
  companyId?: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Resolve, cancel or reopen a request with an optional note (T-1811 D7). The call carries the version the person was
 * looking at; if someone changed the request meanwhile the server refuses it and the dialog offers Reload.
 */
export function TransitionRequestDialog({ action, request, companyId, open, onOpenChange }: TransitionRequestDialogProps) {
  const { t } = useRequestsTranslation();
  const invalidate = useInvalidateClientRequests(companyId);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (open) {
      setNote('');
      setError(null);
      setConflict(false);
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: () => transitionClientRequest(request.id, action, { ...(note.trim() ? { note: note.trim() } : {}), expectedVersion: request.version }, companyId),
  });
  const busy = mutation.isPending;

  async function submit() {
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (e) {
      if (isRequestChangedError(e)) {
        setConflict(true);
        return;
      }
      setError(translateApiError(e));
      return;
    }
    toast({ tone: 'success', title: t(`requests:transition.${action}.done`) });
    await invalidate();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t(`requests:transition.${action}.title`)}</DialogTitle>
          <DialogDescription>{t(`requests:transition.${action}.description`, { title: request.title })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('requests:transition.noteLabel')} hint={t('requests:transition.noteHint', { count: note.length, max: CLIENT_REQUEST_NOTE_MAX })}>
            <Textarea rows={3} maxLength={CLIENT_REQUEST_NOTE_MAX} value={note} disabled={busy || conflict} onChange={(e) => setNote(e.target.value)} />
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
          <Button type="button" variant={action === 'cancel' ? 'danger' : 'primary'} loading={busy} disabled={conflict} onClick={() => void submit()}>
            {t(`requests:transition.${action}.confirm`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
