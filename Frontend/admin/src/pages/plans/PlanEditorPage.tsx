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
import { Alert, Button, Card, ConfirmDialog, Form, StatusChip, asTyped, toast } from '../../shared/ui/index.js';

const MONEY = /^\d{1,13}(\.\d{1,2})?$/;

interface Values {
  code: string;
  name: string;
  description: string;
  audience: PlanAudience;
  billingCycle: PlanBillingCycle;
  basePrice: string;
  pricePerClient: string;
  trialDays: string;
  isPublic: boolean;
  features: string[];
  /** One input for each limit, named `limit:` and its key; blank means no limit. */
  [limit: `limit:${string}`]: string;
}

function toValues(plan: PlanView | null, audience: PlanAudience): Values {
  const limits = Object.fromEntries(PLAN_LIMITS.map((l) => [`limit:${l.key}`, String(plan?.limits.find((x) => x.key === l.key)?.value ?? '')]));
  return {
    ...limits,
    code: plan?.code ?? '',
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    audience: plan?.audience ?? audience,
    billingCycle: plan?.billingCycle ?? 'month',
    basePrice: plan?.basePrice ?? '0',
    pricePerClient: plan?.pricePerClient ?? '0',
    trialDays: String(plan?.trialDays ?? 14),
    isPublic: plan?.isPublic ?? true,
    features: plan?.features ?? PLAN_FEATURES.filter((f) => f.built).map((f) => f.key),
  };
}

const limitsFor = (audience: PlanAudience) => PLAN_LIMITS.filter((l) => (l.audience as readonly string[]).includes(audience));

/** `/plans/new` and `/plans/:planId`. */
export function PlanEditorPage() {
  const { planId } = useParams();
  const query = useQuery({ queryKey: [...BILLING_KEY, 'plan', planId], queryFn: ({ signal }) => getPlan(planId!, signal), enabled: planId !== undefined });
  if (planId === undefined) return <Editor plan={null} />;
  if (query.data) return <Editor key={`${query.data.id}:${query.data.version}`} plan={query.data} />;
  return <PlansFrame tab="plans">{query.isError ? <LoadFailed query={query} /> : <CardsLoading />}</PlansFrame>;
}

function Editor({ plan }: { plan: PlanView | null }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const queryClient = useQueryClient();
  const canPublish = usePermission('plans.delete');
  const [confirming, setConfirming] = useState<'active' | 'archived' | null>(null);
  const free = Number(plan?.basePrice) === 0 && Number(plan?.pricePerClient) === 0;

  const stored = (saved: PlanView) => {
    void queryClient.invalidateQueries({ queryKey: BILLING_KEY });
    queryClient.setQueryData([...BILLING_KEY, 'plan', saved.id], saved);
  };
  const status = useMutation({
    mutationFn: (next: 'active' | 'archived') => setPlanStatus(plan!.id, plan!.version, next),
    onSuccess: stored,
    onSettled: () => setConfirming(null),
  });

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
      {status.error ? <Alert tone="danger" title={translateApiError(status.error)} /> : null}
      {plan?.status === 'archived' ? <Alert tone="info" title={t('plans:editor.archivedNote')} /> : null}
      {plan && plan.status !== 'archived' && plan.subscriberCount > 0 ? <Alert tone="warning" title={t('plans:editor.affects', { count: plan.subscriberCount })} /> : null}
      <PlanForm plan={plan} onSaved={stored} />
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

function PlanForm({ plan, onSaved }: { plan: PlanView | null; onSaved: (saved: PlanView) => void }) {
  const { t } = useAppTranslation(['plans', 'common']);
  const text = usePlanText();
  const navigate = useNavigate();
  const canEdit = usePermission('plans.create');
  const isPartner = useSeller() === 'partner';
  // M43: a partner sells only what its own plan includes. Without a plan of its own nothing is held back.
  const own = useQuery({ queryKey: MY_BILLING_KEY, queryFn: ({ signal }) => getMyBilling(signal), enabled: isPartner });
  const ownFeatures = own.data?.subscription?.features;
  const notOwned = (key: string) => ownFeatures !== undefined && !ownFeatures.includes(key) && !plan?.features.includes(key);

  if (isPartner && own.isPending) return <CardsLoading />;
  const initial = toValues(plan, isPartner ? 'company' : 'partner');

  async function save(values: Values) {
    const body = {
      name: values.name.trim(),
      description: values.description.trim() || null,
      billingCycle: values.billingCycle,
      basePrice: values.basePrice.trim(),
      pricePerClient: values.audience === 'partner' ? values.pricePerClient.trim() : '0',
      trialDays: Number(values.trialDays),
      isPublic: values.isPublic,
      sortOrder: plan?.sortOrder ?? 100,
      features: values.features as PlanFeatureKey[],
      limits: limitsFor(values.audience).flatMap((l) => (values[`limit:${l.key}`] ? [{ key: l.key as PlanLimitKey, value: Number(values[`limit:${l.key}`]) }] : [])),
    };
    const saved = plan ? await updatePlan(plan.id, { ...body, version: plan.version }) : await createPlan({ ...body, code: values.code.trim(), audience: values.audience });
    toast({ tone: 'success', title: t(plan ? 'plans:editor.saved' : 'plans:editor.created') });
    onSaved(saved);
    if (!plan) navigate(`/plans/${saved.id}`, { replace: true });
  }

  return (
    <Card className="p-4 pb-0 sm:px-6 sm:pt-6">
      <Form
        actions="bar"
        className="pb-4"
        readOnly={!canEdit || plan?.status === 'archived'}
        submitLabel={t(plan ? 'plans:editor.save' : 'plans:editor.create')}
        initialValues={{ ...initial, features: initial.features.filter((key) => !notOwned(key)) } as Values}
        toBody={asTyped}
        onSubmit={save}
        sections={[
          {
            title: t('plans:editor.basics'),
            fields: [
              {
                name: 'audience',
                type: 'radioCards',
                label: t('plans:editor.audience'),
                wide: true,
                show: () => plan === null && !isPartner,
                options: [
                  { value: 'partner', label: t('plans:audiences.partner'), description: t('plans:editor.audiencePartner') },
                  { value: 'company', label: t('plans:audiences.company'), description: t('plans:editor.audienceCompany') },
                ],
              },
              { name: 'name', type: 'text', label: t('plans:editor.name'), required: t('plans:editor.errors.name'), validation: { maxLength: 100 } },
              {
                name: 'code',
                type: 'text',
                label: t('plans:editor.code'),
                hint: t('plans:editor.codeHint'),
                required: t('plans:editor.errors.code'),
                disabled: plan !== null,
                validation: plan ? undefined : { maxLength: 40, pattern: /^[a-z0-9][a-z0-9-]{1,39}$/, message: t('plans:editor.errors.code') },
              },
              { name: 'description', type: 'textarea', label: t('plans:editor.descriptionLabel'), hint: t('plans:editor.descriptionHint'), rows: 2, validation: { maxLength: 500 } },
              {
                name: 'billingCycle',
                type: 'radioCards',
                label: t('plans:editor.cycle'),
                wide: true,
                options: (['month', 'year'] as const).map((c) => ({ value: c, label: t(`plans:cycles.${c}`) })),
              },
              {
                name: 'basePrice',
                type: 'text',
                label: t('plans:editor.basePrice'),
                hint: t('plans:editor.basePriceHint'),
                required: t('plans:editor.errors.price'),
                inputMode: 'decimal',
                validation: { pattern: MONEY, message: t('plans:editor.errors.price') },
              },
              {
                name: 'pricePerClient',
                type: 'text',
                label: t('plans:editor.clientPrice'),
                hint: t('plans:editor.clientPriceHint'),
                required: t('plans:editor.errors.price'),
                show: (values) => values.audience === 'partner',
                inputMode: 'decimal',
                validation: { pattern: MONEY, message: t('plans:editor.errors.price') },
              },
              { name: 'trialDays', type: 'number', label: t('plans:editor.trialDays'), hint: t('plans:editor.trialHint'), required: t('plans:editor.errors.trial'), validation: { max: 90 } },
              { name: 'isPublic', type: 'checkbox', label: t('plans:editor.public'), hint: t('plans:editor.publicHint'), wide: true },
            ],
          },
          {
            title: t('plans:editor.featuresTitle'),
            description: t('plans:editor.featuresHint'),
            fields: [
              {
                name: 'features',
                type: 'checkboxGroup',
                label: t('plans:editor.featuresLabel'),
                wide: true,
                columns: 3,
                options: PLAN_FEATURES.map((f) => ({
                  value: f.key,
                  label: text.feature(f.key),
                  description: 'everyPlan' in f ? t('plans:editor.everyPlan') : !f.built ? t('plans:editor.comingSoon') : notOwned(f.key) ? t('plans:editor.notOwned') : undefined,
                  disabled: notOwned(f.key),
                })),
              },
            ],
          },
          {
            title: t('plans:editor.limitsTitle'),
            description: t('plans:editor.limitsHint'),
            columns: 3,
            fields: PLAN_LIMITS.map((l) => ({
              name: `limit:${l.key}` as const,
              type: 'number' as const,
              label: text.limit(l.key),
              placeholder: t('plans:editor.noLimit'),
              show: (values: Values) => limitsFor(values.audience).includes(l),
            })),
          },
        ]}
      />
    </Card>
  );
}
