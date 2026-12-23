import { PLAN_FEATURES, PLAN_LIMITS } from '@books/shared';
import type { PlanAudience, PlanBillingCycle, PlanFeatureKey, PlanLimitKey, PlanView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { CardsLoading, LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { BILLING_KEY, MY_BILLING_KEY, usePlanText } from '../../entities/billing/index.js';
import { createPlan, getMyBilling, getPlan, setPlanStatus, updatePlan } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Checkbox, ConfirmDialog, FormActions, FormField, FormGrid, Input, RadioCards, SectionCard, StatusChip, Textarea, toast } from '../../shared/ui/index.js';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const WHOLE = /^\d{1,9}$/;

interface Draft {
  code: string;
  name: string;
  description: string;
  audience: PlanAudience;
  billingCycle: PlanBillingCycle;
  basePrice: string;
  pricePerClient: string;
  trialDays: string;
  isPublic: boolean;
  sortOrder: number;
  features: Set<string>;
  limits: Record<string, string>;
}

const NEW: Draft = {
  code: '', name: '', description: '', audience: 'partner', billingCycle: 'month', basePrice: '0', pricePerClient: '0', trialDays: '14', isPublic: true, sortOrder: 100,
  features: new Set(PLAN_FEATURES.filter((f) => f.built).map((f) => f.key)), limits: {},
};

function toDraft(p: PlanView): Draft {
  return {
    code: p.code, name: p.name, description: p.description ?? '', audience: p.audience, billingCycle: p.billingCycle, basePrice: p.basePrice, pricePerClient: p.pricePerClient,
    trialDays: String(p.trialDays), isPublic: p.isPublic, sortOrder: p.sortOrder, features: new Set(p.features), limits: Object.fromEntries(p.limits.map((l) => [l.key, String(l.value)])),
  };
}

/** `/plans/new` and `/plans/:planId`. */
export function PlanEditorPage() {
  const { planId } = useParams();
  const query = useQuery({ queryKey: [...BILLING_KEY, 'plan', planId], queryFn: ({ signal }) => getPlan(planId!, signal), enabled: planId !== undefined });
  if (planId === undefined) return <Editor plan={null} />;
  if (query.data) return <Editor key={`${query.data.id}:${query.data.version}`} plan={query.data} />;
  return <PlansFrame tab="plans">{query.isError ? <LoadFailed query={query} /> : <CardsLoading />}</PlansFrame>;
}

type FieldErrors = Partial<Record<'name' | 'code' | 'basePrice' | 'pricePerClient' | 'trialDays', string>> & { limits?: Record<string, string> };

function Editor({ plan }: { plan: PlanView | null }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const text = usePlanText();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isPartner = useSeller() === 'partner';
  // M43: a partner sells only what its own plan includes. Without a plan of its own nothing is held back.
  const own = useQuery({ queryKey: MY_BILLING_KEY, queryFn: ({ signal }) => getMyBilling(signal), enabled: isPartner });
  const ownFeatures = own.data?.subscription?.features;
  const notOwned = (key: string) => ownFeatures !== undefined && !ownFeatures.includes(key) && !plan?.features.includes(key);
  const canEdit = usePermission('plans.create');
  const canPublish = usePermission('plans.delete');
  const [draft, setDraft] = useState<Draft>(() => (plan ? toDraft(plan) : isPartner ? { ...NEW, audience: 'company' } : NEW));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirming, setConfirming] = useState<'active' | 'archived' | null>(null);
  const locked = !canEdit || plan?.status === 'archived';
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const limits = PLAN_LIMITS.filter((l) => (l.audience as readonly string[]).includes(draft.audience));

  const stored = (saved: PlanView) => {
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    queryClient.setQueryData([...BILLING_KEY, 'plan', saved.id], saved);
  };
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        billingCycle: draft.billingCycle,
        basePrice: draft.basePrice.trim(),
        pricePerClient: draft.audience === 'partner' ? draft.pricePerClient.trim() : '0',
        trialDays: Number(draft.trialDays),
        isPublic: draft.isPublic,
        sortOrder: draft.sortOrder,
        features: [...draft.features].filter((key) => !notOwned(key)) as PlanFeatureKey[],
        limits: limits.flatMap((l) => (draft.limits[l.key]?.trim() ? [{ key: l.key as PlanLimitKey, value: Number(draft.limits[l.key]) }] : [])),
      };
      return plan ? updatePlan(plan.id, { ...body, version: plan.version }) : createPlan({ ...body, code: draft.code.trim(), audience: draft.audience });
    },
    onSuccess: (saved) => {
      stored(saved);
      toast({ tone: 'success', title: t(plan ? 'plans:editor.saved' : 'plans:editor.created') });
      if (!plan) navigate(`/plans/${saved.id}`, { replace: true });
    },
  });
  const status = useMutation({
    mutationFn: (next: 'active' | 'archived') => setPlanStatus(plan!.id, plan!.version, next),
    onSuccess: stored,
    onSettled: () => setConfirming(null),
  });

  const submit = () => {
    const next: FieldErrors = {};
    if (draft.name.trim() === '') next.name = t('plans:editor.errors.name');
    if (!plan && !/^[a-z0-9][a-z0-9-]{1,39}$/.test(draft.code.trim())) next.code = t('plans:editor.errors.code');
    if (!MONEY.test(draft.basePrice.trim())) next.basePrice = t('plans:editor.errors.price');
    if (draft.audience === 'partner' && !MONEY.test(draft.pricePerClient.trim())) next.pricePerClient = t('plans:editor.errors.price');
    if (!WHOLE.test(draft.trialDays.trim()) || Number(draft.trialDays) > 90) next.trialDays = t('plans:editor.errors.trial');
    const badLimits = limits.filter((l) => draft.limits[l.key]?.trim() && !WHOLE.test(draft.limits[l.key]!.trim()));
    if (badLimits.length > 0) next.limits = Object.fromEntries(badLimits.map((l) => [l.key, t('plans:editor.errors.limit')]));
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };
  const err = (message: string | undefined) => (message ? { error: message } : {});
  const failure = save.error ?? status.error;
  const free = Number(draft.basePrice) === 0 && Number(draft.pricePerClient) === 0;

  return (
    <PlansFrame
      tab="plans"
      title={plan ? plan.name : t('plans:editor.newTitle')}
      action={
        plan && canPublish ? (
          plan.status === 'active' ? (
            <Button variant="secondary" onClick={() => setConfirming('archived')}>
              {t('plans:editor.archive')}
            </Button>
          ) : (
            <Button onClick={() => setConfirming('active')}>{t(plan.status === 'draft' ? 'plans:editor.publish' : 'plans:editor.restore')}</Button>
          )
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link to="/plans" className="text-primary hover:underline">
          {t('plans:editor.back')}
        </Link>
        {plan ? <StatusChip tone={plan.status === 'active' ? 'success' : 'neutral'}>{t(`plans:status.${plan.status}`)}</StatusChip> : null}
      </div>
      {failure ? <Alert tone="danger" title={translateApiError(failure)} /> : null}
      {plan?.status === 'archived' ? <Alert tone="info" title={t('plans:editor.archivedNote')} /> : null}
      {plan && plan.status !== 'archived' && plan.subscriberCount > 0 ? <Alert tone="warning" title={t('plans:editor.affects', { count: plan.subscriberCount })} /> : null}
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={locked} className="contents">
          <SectionCard title={t('plans:editor.basics')}>
            <div className="flex flex-col gap-4">
              {plan || isPartner ? null : (
                <RadioCards
                  aria-label={t('plans:editor.audience')}
                  value={draft.audience}
                  onValueChange={(v) => set('audience', v as PlanAudience)}
                  options={[
                    { value: 'partner', label: t('plans:audiences.partner'), description: t('plans:editor.audiencePartner') },
                    { value: 'company', label: t('plans:audiences.company'), description: t('plans:editor.audienceCompany') },
                  ]}
                />
              )}
              <FormGrid>
                <FormField label={t('plans:editor.name')} required {...err(errors.name)}>
                  <Input value={draft.name} maxLength={100} onChange={(e) => set('name', e.target.value)} />
                </FormField>
                <FormField label={t('plans:editor.code')} required hint={t('plans:editor.codeHint')} {...err(errors.code)}>
                  <Input value={draft.code} maxLength={40} disabled={plan !== null || locked} onChange={(e) => set('code', e.target.value)} />
                </FormField>
              </FormGrid>
              <FormField label={t('plans:editor.descriptionLabel')} hint={t('plans:editor.descriptionHint')}>
                <Textarea value={draft.description} maxLength={500} rows={2} onChange={(e) => set('description', e.target.value)} />
              </FormField>
              <RadioCards
                aria-label={t('plans:editor.cycle')}
                value={draft.billingCycle}
                onValueChange={(v) => set('billingCycle', v as PlanBillingCycle)}
                options={(['month', 'year'] as const).map((c) => ({ value: c, label: t(`plans:cycles.${c}`), disabled: locked }))}
              />
              <FormGrid columns={3}>
                <FormField label={t('plans:editor.basePrice')} required hint={t('plans:editor.basePriceHint')} {...err(errors.basePrice)}>
                  <Input inputMode="decimal" value={draft.basePrice} onChange={(e) => set('basePrice', e.target.value)} />
                </FormField>
                {draft.audience === 'partner' ? (
                  <FormField label={t('plans:editor.clientPrice')} required hint={t('plans:editor.clientPriceHint')} {...err(errors.pricePerClient)}>
                    <Input inputMode="decimal" value={draft.pricePerClient} onChange={(e) => set('pricePerClient', e.target.value)} />
                  </FormField>
                ) : null}
                <FormField label={t('plans:editor.trialDays')} required hint={t('plans:editor.trialHint')} {...err(errors.trialDays)}>
                  <Input inputMode="numeric" value={draft.trialDays} onChange={(e) => set('trialDays', e.target.value)} />
                </FormField>
              </FormGrid>
              <label className="flex items-start gap-3 text-sm">
                <Checkbox checked={draft.isPublic} disabled={locked} onChange={(e) => set('isPublic', e.target.checked)} />
                <span>
                  <span className="font-medium text-text">{t('plans:editor.public')}</span>
                  <span className="block text-text-muted">{t('plans:editor.publicHint')}</span>
                </span>
              </label>
            </div>
          </SectionCard>
          <SectionCard title={t('plans:editor.featuresTitle')} description={t('plans:editor.featuresHint')}>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PLAN_FEATURES.map((f) => (
                <li key={f.key}>
                  <label className="flex items-center gap-3 text-sm text-text">
                    <Checkbox
                      checked={draft.features.has(f.key) && !notOwned(f.key)}
                      disabled={locked || notOwned(f.key)}
                      onChange={(e) => {
                        const next = new Set(draft.features);
                        if (e.target.checked) next.add(f.key);
                        else next.delete(f.key);
                        set('features', next);
                      }}
                    />
                    {text.feature(f.key)}
                    {!f.built ? <StatusChip tone="neutral">{t('plans:editor.comingSoon')}</StatusChip> : notOwned(f.key) ? <StatusChip tone="neutral">{t('plans:editor.notOwned')}</StatusChip> : null}
                  </label>
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title={t('plans:editor.limitsTitle')} description={t('plans:editor.limitsHint')}>
            <FormGrid columns={3}>
              {limits.map((l) => (
                <FormField key={l.key} label={text.limit(l.key)} {...err(errors.limits?.[l.key])}>
                  <Input
                    inputMode="numeric"
                    placeholder={t('plans:editor.noLimit')}
                    value={draft.limits[l.key] ?? ''}
                    onChange={(e) => set('limits', { ...draft.limits, [l.key]: e.target.value })}
                  />
                </FormField>
              ))}
            </FormGrid>
          </SectionCard>
        </fieldset>
        {locked ? null : (
          <FormActions
            end={
              <Button type="submit" loading={save.isPending}>
                {t(plan ? 'plans:editor.save' : 'plans:editor.create')}
              </Button>
            }
          />
        )}
      </form>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => (open ? undefined : setConfirming(null))}
        title={t(confirming === 'archived' ? 'plans:editor.archiveTitle' : 'plans:editor.publishTitle')}
        description={confirming === 'archived' ? t('plans:editor.archiveText') : `${t('plans:editor.publishText')}${free ? ` ${t('plans:editor.publishFree')}` : ''}`}
        confirmLabel={t(confirming === 'archived' ? 'plans:editor.archive' : 'plans:editor.publish')}
        pending={status.isPending}
        onConfirm={() => (confirming ? status.mutate(confirming) : undefined)}
      />
    </PlansFrame>
  );
}
