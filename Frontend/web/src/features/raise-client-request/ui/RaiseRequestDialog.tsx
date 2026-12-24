import {
  CLIENT_REQUEST_BODY_MAX,
  CLIENT_REQUEST_PERIOD_LABEL_MAX,
  CLIENT_REQUEST_PRIORITIES,
  CLIENT_REQUEST_TITLE_MAX,
  CLIENT_REQUEST_TITLE_MIN,
  createClientRequestBody,
} from '@books/shared';
import type { ClientRequestKind, ClientRequestPriority, CreateClientRequestBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { LinkChip } from './LinkChip.js';
import { QuickPicks } from './QuickPicks.js';
import { practiceRequestRoute, requestRoute, useClientContext, useInvalidateClientRequests, usePracticeFirmId, useRequestSide } from '../../../entities/client-request/index.js';
import { ClientPicker } from '../../../entities/engagement/index.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { createClientRequest } from '../../../shared/api/client-requests.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { addDaysIso, todayIso } from '../../../shared/lib/dates.js';
import { Alert, FormDialog, toast } from '../../../shared/ui/index.js';
import type { QuickPick } from '../model/quickPicks.js';
import { quickPickTitle } from '../model/quickPicks.js';

/** The entry a request is raised about: opened from a document or voucher, never picked by search (T-1812 D3). */
export interface RaiseRequestLink {
  type: string;
  id: string;
  /** "INV-0012 · Mehta Traders · ₹1,18,000.00", built by the caller from the page's own data (money from decimal strings). */
  label: string;
}

export interface RaiseRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link?: RaiseRequestLink | undefined;
  /** Which kind the dialog starts on (the practice list's "Request documents" starts on a document request). */
  initialKind?: 'query' | 'document' | undefined;
}

interface Values {
  client: PickedClient | null;
  kind: ClientRequestKind;
  pick: QuickPick | null;
  link: RaiseRequestLink | null;
  title: string;
  periodLabel: string;
  body: string;
  dueOn: string;
  priority: ClientRequestPriority;
}

const DOCUMENT_DUE_DAYS = 7;
/** A document request is due in a week by default; a question has no default. */
const usualDueDate = (kind: ClientRequestKind) => (kind === 'document' ? addDaysIso(todayIso(), DOCUMENT_DUE_DAYS) : '');

/**
 * One side-aware dialog (T-1812 D1). Practice side: "Ask the client" with a choice of a question about an entry or a
 * document request (quick picks prefill an editable title). Client side: "Ask your accountant", always a question.
 * Validated with the shared `createClientRequestBody`, the same schema the server uses.
 */
export function RaiseRequestDialog({ open, onOpenChange, link, initialKind }: RaiseRequestDialogProps) {
  // The form is mounted only while open, so every opening (or a different entry) starts from fresh initial state.
  if (!open) return null;
  return <RaiseRequestForm key={`${link?.type ?? ''}:${link?.id ?? ''}:${initialKind ?? ''}`} onOpenChange={onOpenChange} link={link} initialKind={initialKind} />;
}

interface RaiseRequestFormProps {
  onOpenChange: (open: boolean) => void;
  link: RaiseRequestLink | undefined;
  initialKind: 'query' | 'document' | undefined;
}

function RaiseRequestForm({ onOpenChange, link, initialKind }: RaiseRequestFormProps) {
  const { t } = useRequestsTranslation();
  const navigate = useNavigate();
  const side = useRequestSide();
  const firmId = usePracticeFirmId();
  // Outside a company's books (acting as the firm) the request needs a client; the id comes from the picker, never typed in.
  const needsClient = side === 'practice' && firmId !== null;
  const [clientId, setClientId] = useState<string | undefined>(undefined);
  const { context } = useClientContext();
  const invalidate = useInvalidateClientRequests(clientId);
  const practice = side === 'practice';
  const noFirm = !practice && context !== null && context.managingFirm === null;
  const mutation = useMutation({ mutationFn: ({ body, companyId }: { body: CreateClientRequestBody; companyId: string | undefined }) => createClientRequest(body, companyId) });
  const firstKind: ClientRequestKind = practice ? (initialKind ?? 'query') : 'question';

  function follow(patch: Partial<Values>, now: Values): Partial<Values> {
    if ('client' in patch) setClientId(patch.client?.id);
    if (patch.kind) return { ...patch, pick: null, ...(now.dueOn === usualDueDate(now.kind) ? { dueOn: usualDueDate(patch.kind) } : {}) };
    if (patch.pick) return { ...patch, title: quickPickTitle(t, patch.pick, now.periodLabel) };
    // The title follows the period only while it is still exactly what the quick pick wrote.
    if (patch.periodLabel !== undefined && now.pick && now.title === quickPickTitle(t, now.pick, now.periodLabel)) {
      return { ...patch, title: quickPickTitle(t, now.pick, patch.periodLabel) };
    }
    return patch;
  }

  const toBody = ({ kind, title, body, dueOn, priority, periodLabel, link: entry }: Values) => ({
    kind,
    title: title.trim(),
    body: body.trim(),
    ...(dueOn ? { dueOn } : {}),
    ...(practice ? { priority } : {}),
    ...(kind === 'document' && periodLabel.trim() ? { periodLabel: periodLabel.trim() } : {}),
    // A document request is never linked: the server refuses it.
    ...(entry && kind !== 'document' ? { link: { type: entry.type, id: entry.id } } : {}),
  });

  async function send(body: CreateClientRequestBody, client: PickedClient | null) {
    const created = await mutation.mutateAsync({ body, companyId: client?.id });
    const name = practice ? (needsClient ? client?.name : context?.companyName) : context?.managingFirm?.name;
    toast({
      tone: 'success',
      title: name ? t(practice ? 'requests:raise.sentTo' : 'requests:raise.questionSentTo', { name }) : t(practice ? 'requests:raise.sent' : 'requests:raise.questionSent'),
    });
    await invalidate();
    onOpenChange(false);
    if (client) void navigate(practiceRequestRoute(client.id, created.request.id), { state: { company: client } });
    else void navigate(requestRoute(created.request.id));
  }

  const titleInvalid = t('requests:raise.titleInvalid', { min: CLIENT_REQUEST_TITLE_MIN, max: CLIENT_REQUEST_TITLE_MAX });
  const isDocument = ({ kind }: Values) => kind === 'document';
  return (
    <FormDialog
      size="lg"
      columns={2}
      onClose={() => onOpenChange(false)}
      title={practice ? t('requests:raise.titlePractice') : t('requests:raise.titleClient')}
      description={practice ? t('requests:raise.descriptionPractice') : t('requests:raise.descriptionClient')}
      submitLabel={practice ? t('requests:raise.send') : t('requests:raise.sendQuestion')}
      readOnly={noFirm}
      notice={noFirm ? <Alert tone="warning" title={t('errors:reason.CLIENT_REQUEST_NO_FIRM')} /> : null}
      initialValues={
        { client: null, kind: firstKind, pick: null, link: link ?? null, title: '', periodLabel: '', body: '', dueOn: practice ? usualDueDate(firstKind) : '', priority: 'normal' } as Values
      }
      derive={follow}
      schema={createClientRequestBody}
      toBody={toBody}
      onSubmit={(body, { values }) => send(body, needsClient ? values.client : null)}
      fields={[
        {
          name: 'client',
          type: 'custom',
          wide: true,
          label: t('requests:raise.clientLabel'),
          hint: t('requests:raise.clientHint'),
          required: t('requests:raise.clientRequired'),
          show: () => needsClient,
          render: ({ value, onChange }) => (
            <ClientPicker firmId={firmId} value={value as PickedClient | null} onChange={onChange} placeholder={t('requests:raise.clientPlaceholder')} emptyText={t('requests:raise.clientEmpty')} />
          ),
        },
        {
          name: 'kind',
          type: 'radioCards',
          wide: true,
          columns: 2,
          label: t('requests:raise.kindLabel'),
          show: () => practice,
          options: (['query', 'document'] as const).map((value) => ({
            value,
            label: t(`requests:raise.kind.${value}.title`),
            description: t(`requests:raise.kind.${value}.description`),
          })),
        },
        {
          name: 'pick',
          type: 'custom',
          wide: true,
          label: t('requests:raise.quickPicks'),
          show: (v) => practice && isDocument(v),
          render: ({ value, onChange }) => <QuickPicks value={value as QuickPick | null} onChange={onChange} />,
        },
        {
          name: 'link',
          type: 'custom',
          wide: true,
          label: t('requests:raise.linkLabel'),
          hint: (v) => (isDocument(v) ? t('requests:raise.linkDocumentHint') : undefined),
          show: (v) => v.link !== null,
          render: ({ values, onChange }) => <LinkChip label={values.link?.label ?? ''} disabled={isDocument(values)} onRemove={() => onChange(null)} />,
        },
        {
          name: 'title',
          type: 'text',
          wide: true,
          label: t('requests:raise.titleLabel'),
          placeholder: ({ kind }) => t(`requests:raise.titlePlaceholder.${kind}`),
          required: titleInvalid,
          validation: { minLength: CLIENT_REQUEST_TITLE_MIN, maxLength: CLIENT_REQUEST_TITLE_MAX, message: titleInvalid },
        },
        {
          name: 'periodLabel',
          type: 'text',
          wide: true,
          label: t('requests:raise.periodLabel'),
          hint: t('requests:raise.periodHint'),
          show: isDocument,
          validation: { maxLength: CLIENT_REQUEST_PERIOD_LABEL_MAX },
        },
        {
          name: 'body',
          type: 'textarea',
          rows: 4,
          label: t('requests:raise.bodyLabel'),
          placeholder: ({ kind }) => t(`requests:raise.bodyPlaceholder.${kind}`),
          required: t('requests:raise.bodyInvalid', { max: CLIENT_REQUEST_BODY_MAX }),
          validation: { maxLength: CLIENT_REQUEST_BODY_MAX },
        },
        {
          name: 'dueOn',
          type: 'date',
          label: t('requests:raise.dueLabel'),
          hint: t('requests:raise.dueHint'),
          validation: { min: todayIso(), message: t('requests:raise.duePast') },
        },
        {
          name: 'priority',
          type: 'select',
          label: t('requests:raise.priorityLabel'),
          show: () => practice,
          options: CLIENT_REQUEST_PRIORITIES.map((value) => ({ value, label: t(`requests:priority.${value}`) })),
        },
      ]}
    />
  );
}
