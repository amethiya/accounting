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
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { LinkChip } from './LinkChip.js';
import { practiceRequestRoute, requestRoute, useClientContext, useInvalidateClientRequests, usePracticeFirmId, useRequestSide } from '../../../entities/client-request/index.js';
import { useEngagements } from '../../../entities/engagement/index.js';
import { createClientRequest } from '../../../shared/api/client-requests.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { addDaysIso, isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import {
  Alert,
  Button,
  Combobox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  RadioCards,
  Select,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';
import type { QuickPick } from '../model/quickPicks.js';
import { QUICK_PICKS, quickPickTitle } from '../model/quickPicks.js';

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

type Problems = Partial<Record<'title' | 'body' | 'dueOn' | 'periodLabel' | 'client', string>>;

const DOCUMENT_DUE_DAYS = 7;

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

/** The client a practice user picks when no company is open: the firm's active clients (only the ones the user can reach), searched on the server. */
function useClientPicker(firmId: string | null) {
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const clients = useEngagements(firmId, { status: 'active', page: 1, pageSize: 30, ...(term.length >= 2 ? { search: term } : {}) });
  const options = useMemo(() => (clients.data?.data ?? []).map((c) => ({ value: c.companyId, label: c.companyName, ...(c.companyGstin ? { hint: c.companyGstin } : {}) })), [clients.data]);
  return { options, setSearch, loading: clients.isFetching, data: clients.data?.data ?? [] };
}

function RaiseRequestForm({ onOpenChange, link, initialKind }: RaiseRequestFormProps) {
  const { t } = useRequestsTranslation();
  const navigate = useNavigate();
  const side = useRequestSide();
  const firmId = usePracticeFirmId();
  // Outside a company's books (acting as the firm) the request needs a client; the id comes from the picker, never typed in.
  const needsClient = side === 'practice' && firmId !== null;
  const picker = useClientPicker(needsClient ? firmId : null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string | null>(null);
  const { context } = useClientContext();
  const invalidate = useInvalidateClientRequests(clientId ?? undefined);
  const practice = side === 'practice';

  const [kind, setKind] = useState<ClientRequestKind>(practice ? (initialKind ?? 'query') : 'question');
  const [pick, setPick] = useState<QuickPick | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [dueOn, setDueOn] = useState(practice && initialKind === 'document' ? addDaysIso(todayIso(), DOCUMENT_DUE_DAYS) : '');
  const [dueTouched, setDueTouched] = useState(false);
  const [priority, setPriority] = useState<ClientRequestPriority>('normal');
  const [period, setPeriod] = useState('');
  const [linked, setLinked] = useState<RaiseRequestLink | undefined>(link);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({ mutationFn: (payload: CreateClientRequestBody) => createClientRequest(payload, needsClient ? (clientId ?? undefined) : undefined) });
  const busy = mutation.isPending;
  const isDocument = kind === 'document';

  function chooseKind(next: string) {
    const value = next as ClientRequestKind;
    setKind(value);
    setPick(null);
    // A document request is due in a week by default; a question has no default. A date the user typed is kept.
    if (!dueTouched) setDueOn(value === 'document' ? addDaysIso(todayIso(), DOCUMENT_DUE_DAYS) : '');
  }

  function choosePick(next: QuickPick) {
    setPick(next);
    setTitle(quickPickTitle(t, next, period));
  }

  function changePeriod(next: string) {
    // The title follows the period only while it is still exactly what the quick pick wrote.
    if (pick && title === quickPickTitle(t, pick, period)) setTitle(quickPickTitle(t, pick, next));
    setPeriod(next);
  }

  function validate(): { payload: CreateClientRequestBody | null; problems: Problems } {
    const problems: Problems = {};
    if (needsClient && clientId === null) problems.client = t('requests:raise.clientRequired');
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < CLIENT_REQUEST_TITLE_MIN || trimmedTitle.length > CLIENT_REQUEST_TITLE_MAX) {
      problems.title = t('requests:raise.titleInvalid', { min: CLIENT_REQUEST_TITLE_MIN, max: CLIENT_REQUEST_TITLE_MAX });
    }
    if (body.trim() === '' || body.trim().length > CLIENT_REQUEST_BODY_MAX) problems.body = t('requests:raise.bodyInvalid', { max: CLIENT_REQUEST_BODY_MAX });
    if (dueOn !== '' && (!isIsoDate(dueOn) || dueOn < todayIso())) problems.dueOn = t('requests:raise.duePast');
    if (isDocument && period.trim().length > CLIENT_REQUEST_PERIOD_LABEL_MAX) problems.periodLabel = t('requests:raise.periodInvalid', { max: CLIENT_REQUEST_PERIOD_LABEL_MAX });
    if (Object.keys(problems).length > 0) return { payload: null, problems };

    const candidate = {
      kind,
      title: trimmedTitle,
      body: body.trim(),
      ...(dueOn !== '' ? { dueOn } : {}),
      ...(practice ? { priority } : {}),
      ...(isDocument && period.trim() !== '' ? { periodLabel: period.trim() } : {}),
      // A document request is never linked (the server refuses it); the chip is hidden for that kind.
      ...(linked && !isDocument ? { link: { type: linked.type, id: linked.id } } : {}),
    };
    // The shared schema is the final word; anything it still rejects shows as a general error.
    const parsed = createClientRequestBody.safeParse(candidate);
    if (!parsed.success) return { payload: null, problems: { title: t('requests:raise.titleInvalid', { min: CLIENT_REQUEST_TITLE_MIN, max: CLIENT_REQUEST_TITLE_MAX }) } };
    return { payload: parsed.data, problems };
  }

  async function submit() {
    setShowProblems(true);
    setError(null);
    const { payload, problems } = validate();
    if (!payload || Object.keys(problems).length > 0) return;
    try {
      const created = await mutation.mutateAsync(payload);
      const name = practice ? (needsClient ? clientName : context?.companyName) : context?.managingFirm?.name;
      toast({
        tone: 'success',
        title: name
          ? t(practice ? 'requests:raise.sentTo' : 'requests:raise.questionSentTo', { name })
          : t(practice ? 'requests:raise.sent' : 'requests:raise.questionSent'),
      });
      await invalidate();
      onOpenChange(false);
      void navigate(
        needsClient && clientId ? practiceRequestRoute(clientId, created.request.id) : requestRoute(created.request.id),
        needsClient && clientId && clientName ? { state: { company: { id: clientId, name: clientName } } } : undefined,
      );
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  const kindOptions = (['query', 'document'] as const).map((value) => ({
    value,
    label: t(`requests:raise.kind.${value}.title`),
    description: t(`requests:raise.kind.${value}.description`),
  }));
  const priorityOptions = CLIENT_REQUEST_PRIORITIES.map((value) => ({ value, label: t(`requests:priority.${value}`) }));
  const noFirm = !practice && context !== null && context.managingFirm === null;
  const problems = showProblems ? validate().problems : {};

  return (
    <Dialog open onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] overflow-y-auto sm:max-w-[640px] max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{practice ? t('requests:raise.titlePractice') : t('requests:raise.titleClient')}</DialogTitle>
          <DialogDescription>{practice ? t('requests:raise.descriptionPractice') : t('requests:raise.descriptionClient')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {noFirm ? <Alert tone="warning" title={t('errors:reason.CLIENT_REQUEST_NO_FIRM')} /> : null}
          {needsClient ? (
            <FormField label={t('requests:raise.clientLabel')} required hint={t('requests:raise.clientHint')} {...(problems.client ? { error: problems.client } : {})}>
              <Combobox
                value={clientId}
                options={clientId && clientName && !picker.options.some((o) => o.value === clientId) ? [{ value: clientId, label: clientName }, ...picker.options] : picker.options}
                disabled={busy}
                loading={picker.loading}
                placeholder={t('requests:raise.clientPlaceholder')}
                emptyText={t('requests:raise.clientEmpty')}
                onSearchChange={picker.setSearch}
                onValueChange={(next) => {
                  setClientId(next);
                  setClientName(next ? (picker.data.find((c) => c.companyId === next)?.companyName ?? null) : null);
                }}
              />
            </FormField>
          ) : null}
          {practice ? <RadioCards aria-label={t('requests:raise.kindLabel')} options={kindOptions} value={kind} onValueChange={chooseKind} columns={2} /> : null}

          {practice && isDocument ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-text">{t('requests:raise.quickPicks')}</span>
              <div role="group" aria-label={t('requests:raise.quickPicks')} className="flex flex-wrap gap-2">
                {QUICK_PICKS.map((value) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-pressed={pick === value}
                    className={pick === value ? 'border-primary bg-primary-subtle' : undefined}
                    onClick={() => choosePick(value)}
                  >
                    {t(`requests:quickPick.${value}`)}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {linked && !isDocument ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-text">{t('requests:raise.linkLabel')}</span>
              <LinkChip label={linked.label} disabled={busy} onRemove={() => setLinked(undefined)} />
            </div>
          ) : null}
          {linked && isDocument ? <p className="text-sm text-text-muted">{t('requests:raise.linkDocumentHint')}</p> : null}

          <FormField label={t('requests:raise.titleLabel')} required {...(problems.title ? { error: problems.title } : {})}>
            <Input value={title} maxLength={CLIENT_REQUEST_TITLE_MAX} disabled={busy} placeholder={t(`requests:raise.titlePlaceholder.${kind}`)} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          {isDocument ? (
            <FormField label={t('requests:raise.periodLabel')} hint={t('requests:raise.periodHint')} {...(problems.periodLabel ? { error: problems.periodLabel } : {})}>
              <Input value={period} maxLength={CLIENT_REQUEST_PERIOD_LABEL_MAX} disabled={busy} onChange={(e) => changePeriod(e.target.value)} className="sm:w-60" />
            </FormField>
          ) : null}
          <FormField label={t('requests:raise.bodyLabel')} required {...(problems.body ? { error: problems.body } : {})}>
            <Textarea value={body} rows={4} maxLength={CLIENT_REQUEST_BODY_MAX} disabled={busy} placeholder={t(`requests:raise.bodyPlaceholder.${kind}`)} onChange={(e) => setBody(e.target.value)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('requests:raise.dueLabel')} hint={t('requests:raise.dueHint')} {...(problems.dueOn ? { error: problems.dueOn } : {})}>
              <Input
                type="date"
                value={dueOn}
                min={todayIso()}
                disabled={busy}
                onChange={(e) => {
                  setDueTouched(true);
                  setDueOn(e.target.value);
                }}
              />
            </FormField>
            {practice ? (
              <FormField label={t('requests:raise.priorityLabel')}>
                <Select value={priority} options={priorityOptions} disabled={busy} onValueChange={(v) => setPriority(v as ClientRequestPriority)} />
              </FormField>
            ) : null}
          </div>
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('requests:raise.cancel')}
          </Button>
          <Button type="button" loading={busy} disabled={noFirm} onClick={() => void submit()}>
            {practice ? t('requests:raise.send') : t('requests:raise.sendQuestion')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
