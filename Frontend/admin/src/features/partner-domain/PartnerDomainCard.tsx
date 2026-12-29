import { hostnameOf, partnerHostname } from '@books/shared';
import type { PartnerDomainView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseMutationResult } from '@tanstack/react-query';
import { Copy, ExternalLink } from 'lucide-react';
import { useState } from 'react';

import { useInvalidatePartners } from '../../entities/partner/index.js';
import { checkPartnerDomain, getPartnerDomain, removePartnerDomain, setPartnerDomain } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDateTimeIst } from '../../shared/lib/retention-format.js';
import { Alert, Button, CardSkeleton, ConfirmDialog, FormField, Input, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

const keyOf = (partnerId: string) => ['partners', 'domain', partnerId] as const;
type Domain = NonNullable<PartnerDomainView['domain']>;
const STATUS_TONE = { waiting: 'info', connected: 'success', problem: 'warning' } as const;

function CopyValue({ label, value }: { label: string; value: string }) {
  const { t } = useAppTranslation('partners');
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => toast({ tone: 'success', title: t('domain.copied') }),
      () => toast({ tone: 'danger', title: t('domain.copyFailed') }),
    );
  return (
    <div className="flex min-w-0 items-start gap-2">
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-text-muted">{label}</dt>
        <dd className="break-all font-mono text-sm text-text">{value}</dd>
      </div>
      <Button type="button" size="sm" variant="ghost" aria-label={t('domain.copy', { what: label })} onClick={() => void copy()}>
        <Copy className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function RecordItem({ record }: { record: Domain['records'][number] }) {
  const { t } = useAppTranslation('partners');
  return (
    <li className="rounded-md border border-border p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium text-text">{t(`domain.record.${record.purpose}`)}</span>
        <StatusChip tone={record.found ? 'success' : 'info'}>{record.found ? t('domain.record.found') : t('domain.record.missing')}</StatusChip>
      </div>
      <dl className="grid gap-3 lg:grid-cols-[6rem_1fr_1fr]">
        <div>
          <dt className="text-xs text-text-muted">{t('domain.record.type')}</dt>
          <dd className="font-mono text-sm text-text">{record.type}</dd>
        </div>
        <CopyValue label={t('domain.record.name')} value={record.name} />
        <CopyValue label={t('domain.record.value')} value={record.value} />
      </dl>
    </li>
  );
}

function AddressForm({ save, disabled }: { save: UseMutationResult<PartnerDomainView, Error, string>; disabled: boolean }) {
  const { t } = useAppTranslation('partners');
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-3 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = partnerHostname.safeParse(typed).success;
        setInvalid(!ok);
        if (ok) save.mutate(hostnameOf(typed));
      }}
    >
      <FormField label={t('domain.field')} hint={t('domain.hint')} {...(invalid ? { error: t('domain.invalid') } : {})}>
        <Input value={typed} maxLength={300} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder={t('domain.placeholder')} disabled={disabled} onChange={(e) => setTyped(e.target.value)} />
      </FormField>
      <div>
        <Button type="submit" size="sm" loading={save.isPending} disabled={disabled || typed.trim() === ''}>
          {t('domain.save')}
        </Button>
      </div>
    </form>
  );
}

/** T-5601: the partner's own web address, and the two records to add where they bought the domain. */
export function PartnerDomainCard({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  const { t, i18n } = useAppTranslation(['partners', 'common']);
  const queryClient = useQueryClient();
  const invalidate = useInvalidatePartners();
  const [removing, setRemoving] = useState(false);
  const query = useQuery({ queryKey: keyOf(partnerId), queryFn: ({ signal }) => getPartnerDomain(partnerId, signal), retry: false });

  const shown = (view: PartnerDomainView) => {
    queryClient.setQueryData(keyOf(partnerId), view);
    // The address on the rest of the page may have changed with it.
    void invalidate();
  };
  const save = useMutation({ mutationFn: (hostname: string) => setPartnerDomain(partnerId, hostname), onSuccess: shown });
  const check = useMutation({
    mutationFn: () => checkPartnerDomain(partnerId),
    onSuccess: (view) => {
      shown(view);
      const connected = view.domain?.status === 'connected';
      toast({ tone: connected ? 'success' : 'info', title: connected ? t('partners:domain.nowConnected') : t('partners:domain.notYet') });
    },
  });
  const remove = useMutation({
    mutationFn: () => removePartnerDomain(partnerId),
    onSuccess: (view) => {
      shown(view);
      toast({ tone: 'success', title: t('partners:domain.removed') });
    },
    onSettled: () => setRemoving(false),
  });

  if (query.isPending) return <CardSkeleton className="h-40" />;
  const failed = query.error ?? save.error ?? check.error ?? remove.error;
  const view = query.data;
  const domain = view?.domain ?? null;

  return (
    <SectionCard title={t('partners:domain.title')} description={t('partners:domain.description')}>
      <div className="flex flex-col gap-4">
        {failed ? <Alert tone="danger" title={translateApiError(failed)} /> : null}
        {view && !view.hostingReady ? <Alert tone="info" title={t('partners:domain.notReady')} description={t('partners:domain.notReadyHint')} /> : null}
        {view ? (
          <p className="text-sm text-text-muted">
            {t('partners:domain.default')} <span className="break-all font-medium text-text">{view.defaultUrl}</span>
          </p>
        ) : null}

        {view && !domain ? canEdit ? <AddressForm save={save} disabled={!view.hostingReady} /> : <p className="text-sm text-text-muted">{t('partners:domain.none')}</p> : null}

        {domain ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              {domain.status === 'waiting' ? (
                <span className="break-all text-base font-semibold text-text">{domain.hostname}</span>
              ) : (
                <a className="inline-flex items-center gap-1 break-all text-base font-semibold text-primary hover:underline" href={domain.url} target="_blank" rel="noreferrer">
                  {domain.hostname}
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              )}
              <StatusChip tone={STATUS_TONE[domain.status]}>{t(`partners:domain.status.${domain.status}`)}</StatusChip>
            </div>
            <p className="text-sm text-text-muted">{t(`partners:domain.statusHint.${domain.status}`)}</p>
            <ol className="flex flex-col gap-3">
              {domain.records.map((record) => (
                <RecordItem key={record.purpose} record={record} />
              ))}
            </ol>
            {domain.lastCheckedAt ? <p className="text-xs text-text-muted">{t('partners:domain.lastChecked', { when: formatDateTimeIst(domain.lastCheckedAt, i18n.language) })}</p> : null}
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" loading={check.isPending} onClick={() => check.mutate()}>
                  {t('partners:domain.check')}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(true)}>
                  {t('partners:domain.remove')}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        tone="danger"
        title={t('partners:domain.removeTitle', { hostname: domain?.hostname ?? '' })}
        description={t('partners:domain.removeBody', { url: view?.defaultUrl ?? '' })}
        confirmLabel={t('partners:domain.remove')}
        cancelLabel={t('common:actions.cancel')}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </SectionCard>
  );
}
