import { CLIENT_REQUEST_PRIORITIES, CLIENT_REQUEST_TITLE_MAX, CLIENT_REQUEST_TITLE_MIN } from '@books/shared';
import type { ClientRequestSummaryView, UpdateClientRequestBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { isRequestChangedError, useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { updateClientRequest } from '../../../shared/api/client-requests.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { Button, FormDialog, toast } from '../../../shared/ui/index.js';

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
  const [conflict, setConflict] = useState(false);
  const mutation = useMutation({ mutationFn: (body: UpdateClientRequestBody) => updateClientRequest(request.id, body, companyId) });
  const titleInvalid = t('requests:edit.titleInvalid', { min: CLIENT_REQUEST_TITLE_MIN, max: CLIENT_REQUEST_TITLE_MAX });
  const opened = request.dueOn ?? '';
  const close = () => {
    setConflict(false);
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t('requests:edit.title')}
      description={t('requests:edit.description')}
      submitLabel={t('requests:edit.save')}
      initialValues={{ title: request.title, dueOn: opened, priority: request.priority }}
      onSubmit={async (_, { values }) => {
        const title = values.title.trim();
        const body: UpdateClientRequestBody = {
          expectedVersion: request.version,
          ...(title !== request.title ? { title } : {}),
          ...(values.dueOn !== opened ? { dueOn: values.dueOn || null } : {}),
          ...(values.priority !== request.priority ? { priority: values.priority } : {}),
        };
        if (Object.keys(body).length > 1) {
          try {
            await mutation.mutateAsync(body);
          } catch (error) {
            setConflict(isRequestChangedError(error));
            throw error;
          }
          toast({ tone: 'success', title: t('requests:edit.done') });
          await invalidate();
        }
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
          name: 'title',
          type: 'text',
          label: t('requests:edit.titleLabel'),
          required: titleInvalid,
          validation: { minLength: CLIENT_REQUEST_TITLE_MIN, maxLength: CLIENT_REQUEST_TITLE_MAX, message: titleInvalid },
        },
        {
          name: 'dueOn',
          type: 'date',
          label: t('requests:edit.dueLabel'),
          hint: t('requests:edit.dueHint'),
          // A date already on the request may stay; a new date may not be in the past (the server checks too).
          validation: { custom: (value) => (value !== '' && value !== opened && String(value) < todayIso() ? t('requests:edit.duePast') : undefined) },
        },
        {
          name: 'priority',
          type: 'select',
          label: t('requests:edit.priorityLabel'),
          options: CLIENT_REQUEST_PRIORITIES.map((value) => ({ value, label: t(`requests:priority.${value}`) })),
        },
      ]}
    />
  );
}
