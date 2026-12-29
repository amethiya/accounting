import { SIGN_OFF_KINDS, SIGN_OFF_TEXT_MAX, periodLabel } from '@books/shared';
import type { SignOffDetailView, SignOffKind } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { usePortalCustomers, usualPeriod } from '../../entities/customer-paper/index.js';
import { SignOffFigures, useInvalidateSignOffs, useSignOffChoices, useSignOffPreview } from '../../entities/sign-off/index.js';
import { askSignOff } from '../../shared/api/signOffs.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Alert, Button, CardSkeleton, Combobox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, RadioCards, Select, Textarea, toast } from '../../shared/ui/index.js';

export interface AskSignOffStart {
  company: { id: string; name: string } | null;
  kind?: SignOffKind;
  period?: string;
}
export interface AskSignOffDialogProps {
  /** Null keeps it closed. A company that is given cannot be changed. */
  start: AskSignOffStart | null;
  /** The firm whose customers can be picked; not needed when the company is given. */
  firmId?: string | undefined;
  onClose: () => void;
  onSent?: ((sent: SignOffDetailView) => void) | undefined;
}

/** The accountant picks a finished year or GST return, sees the figures exactly as the customer will, and sends them. */
export function AskSignOffDialog({ start, firmId, onClose, onSent }: AskSignOffDialogProps) {
  const { t, i18n } = useAppTranslation(['signOff', 'common']);
  const open = start !== null;
  const [company, setCompany] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<SignOffKind>('year_accounts');
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [dueOn, setDueOn] = useState('');
  const invalidate = useInvalidateSignOffs();
  const customers = usePortalCustomers(firmId ?? '', { period: usualPeriod(), pageSize: 20, ...(search ? { search } : {}) }, open && firmId !== undefined && start.company === null);
  const choices = useSignOffChoices(open ? (company?.id ?? null) : null);
  const send = useMutation({ mutationFn: (input: { companyId: string; body: Parameters<typeof askSignOff>[1] }) => askSignOff(input.companyId, input.body), onSettled: () => invalidate() });
  const { reset } = send;
  useEffect(() => {
    if (!start) return;
    setCompany(start.company);
    setSearch('');
    setKind(start.kind ?? 'year_accounts');
    setPicked(start.period ?? null);
    setMessage('');
    setDueOn('');
    reset();
  }, [start, reset]);

  const offered = !choices.data ? [] : kind === 'year_accounts' ? choices.data.years.map((y) => ({ value: y.period, label: y.label })) : choices.data.gstPeriods.map((p) => ({ value: p, label: periodLabel(p, i18n.language) }));
  // The newest one is what is wanted nearly always.
  const period = offered.some((o) => o.value === picked) ? picked : (offered[0]?.value ?? null);
  const preview = useSignOffPreview(company?.id ?? null, period ? { kind, period } : null);
  const rows = customers.data?.data ?? [];
  const options = [...(company && !rows.some((c) => c.id === company.id) ? [company] : []), ...rows].map((c) => ({ value: c.id, label: c.name }));

  async function submit() {
    if (!company || !period) return;
    try {
      const sent = await send.mutateAsync({ companyId: company.id, body: { kind, period, ...(message.trim() ? { message: message.trim() } : {}), ...(dueOn ? { dueOn } : {}) } });
      toast({ tone: 'success', title: t('signOff:ask.done', { name: company.name }) });
      onClose();
      onSent?.(sent);
    } catch {
      // Shown in the dialog.
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !send.isPending && onClose()}>
      <DialogContent className="max-h-[100dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{start?.company ? t('signOff:ask.titleFor', { name: start.company.name }) : t('signOff:ask.title')}</DialogTitle>
          <DialogDescription>{t('signOff:ask.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {start?.company ? null : (
            <FormField label={t('signOff:ask.customer')} required>
              <Combobox
                value={company?.id ?? null}
                options={options}
                loading={customers.isFetching}
                placeholder={t('signOff:ask.customerPlaceholder')}
                emptyText={t('signOff:ask.customerEmpty')}
                onSearchChange={setSearch}
                onValueChange={(id) => {
                  const found = options.find((o) => o.value === id);
                  setCompany(found ? { id: found.value, name: found.label } : null);
                  setPicked(null);
                }}
              />
            </FormField>
          )}
          <RadioCards aria-label={t('signOff:ask.what')} columns={3} value={kind} onValueChange={(next) => setKind(SIGN_OFF_KINDS.find((k) => k === next) ?? 'year_accounts')} options={SIGN_OFF_KINDS.map((k) => ({ value: k, label: t(`signOff:kind.${k}`) }))} />
          {choices.isError ? <Alert tone="danger" title={translateApiError(choices.error)} /> : null}
          {choices.data && offered.length === 0 ? <Alert tone="info" title={t(kind === 'year_accounts' ? 'signOff:ask.noYear' : 'signOff:ask.noGst')} /> : null}
          {period ? (
            <FormField label={t(kind === 'year_accounts' ? 'signOff:ask.year' : 'signOff:ask.period')}>
              <Select value={period} options={offered} disabled={send.isPending} onValueChange={setPicked} />
            </FormField>
          ) : null}
          {period && preview.isPending ? <CardSkeleton className="h-32" /> : null}
          {preview.isError ? <Alert tone="danger" title={translateApiError(preview.error)} /> : null}
          {preview.data ? (
            <section aria-label={t('signOff:ask.preview')} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-text">{t('signOff:ask.preview')}</h3>
              <SignOffFigures figures={preview.data.figures} brief />
              <p className="text-sm text-text-muted">{t('signOff:ask.previewHint')}</p>
            </section>
          ) : null}
          <FormField label={t('signOff:ask.message')} hint={t('signOff:ask.messageHint')}>
            <Textarea rows={3} maxLength={SIGN_OFF_TEXT_MAX} value={message} disabled={send.isPending} onChange={(e) => setMessage(e.target.value)} />
          </FormField>
          <FormField label={t('signOff:ask.dueOn')} hint={t('signOff:ask.dueOnHint')}>
            <Input type="date" min={todayIso()} value={dueOn} disabled={send.isPending} onChange={(e) => setDueOn(e.target.value)} className="sm:w-60" />
          </FormField>
          {send.isError ? <Alert tone="danger" title={translateApiError(send.error)} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={send.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={send.isPending} disabled={!preview.data} onClick={() => void submit()}>
            {t('signOff:ask.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
