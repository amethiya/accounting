import { CLIENT_REQUEST_NOTE_MAX } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { isRequestChangedError, useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { transitionClientRequest } from '../../../shared/api/client-requests.js';
import type { ClientRequestTransition } from '../../../shared/api/client-requests.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { Button, FormDialog, toast } from '../../../shared/ui/index.js';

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
  const [conflict, setConflict] = useState(false);
  const mutation = useMutation({
    mutationFn: (note: string) => transitionClientRequest(request.id, action, { ...(note ? { note } : {}), expectedVersion: request.version }, companyId),
  });
  const close = () => {
    setConflict(false);
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t(`requests:transition.${action}.title`)}
      description={t(`requests:transition.${action}.description`, { title: request.title })}
      submitLabel={t(`requests:transition.${action}.confirm`)}
      submitVariant={action === 'cancel' ? 'danger' : 'primary'}
      initialValues={{ note: '' }}
      onSubmit={async (_, { values }) => {
        try {
          await mutation.mutateAsync(values.note.trim());
        } catch (error) {
          setConflict(isRequestChangedError(error));
          throw error;
        }
        toast({ tone: 'success', title: t(`requests:transition.${action}.done`) });
        await invalidate();
        close();
      }}
      notice={
        conflict ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              void invalidate();
              close();
            }}
          >
            {t('requests:transition.reload')}
          </Button>
        ) : null
      }
      fields={[
        {
          name: 'note',
          type: 'textarea',
          label: t('requests:transition.noteLabel'),
          hint: ({ note }) => t('requests:transition.noteHint', { count: note.length, max: CLIENT_REQUEST_NOTE_MAX }),
          validation: { maxLength: CLIENT_REQUEST_NOTE_MAX },
        },
      ]}
    />
  );
}
