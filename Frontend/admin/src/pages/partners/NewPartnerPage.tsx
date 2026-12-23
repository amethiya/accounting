import { partnerSlug } from '@books/shared';
import type { OnboardPartnerResult } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Handshake } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { BILLING_KEY, usePlanText } from '../../entities/billing/index.js';
import { useInvalidatePartners, usePartnerList } from '../../entities/partner/index.js';
import { ApiError, checkPartnerSlug, listPlans, onboardPartner } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { checkPerson, EMPTY_PERSON, trimPerson } from '../../shared/lib/person-fields.js';
import type { PersonErrors } from '../../shared/lib/person-fields.js';
import { Alert, Button, DescriptionList, EmptyState, FormField, Input, PageContainer, PageHeader, RadioCards, SectionCard, Select, Spinner, cn } from '../../shared/ui/index.js';
import { PersonInputs } from '../../widgets/people/index.js';

const STEPS = ['firm', 'address', 'owner', 'plan', 'review'] as const;
const LAST = STEPS.length - 1;
const NO_PLAN = 'none';

/** "Sharma & Associates" becomes "sharma-associates". */
function suggestSlug(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
}

/** The free/taken answer for the address being typed, asked once typing pauses. */
function useSlugCheck(slug: string) {
  const [settled, setSettled] = useState(slug);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(slug), 400);
    return () => clearTimeout(timer);
  }, [slug]);
  const query = useQuery({
    queryKey: ['partner-slug', settled],
    queryFn: ({ signal }) => checkPartnerSlug(settled, signal),
    enabled: partnerSlug.safeParse(settled).success,
    retry: false,
    staleTime: 10_000,
  });
  return { answer: settled === slug ? query.data : undefined, error: query.error };
}

function StepTrail({ current }: { current: number }) {
  const { t } = useAppTranslation('partners');
  return (
    <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label={t('new.steps')}>
      {STEPS.map((step, index) => (
        <li key={step} aria-current={index === current ? 'step' : undefined} className={cn('flex items-center gap-2 text-sm', index === current ? 'font-medium text-text' : 'text-text-muted')}>
          <span
            className={cn(
              'flex h-6 w-6 items-center justify-center rounded-full border text-xs',
              index <= current ? 'border-transparent bg-primary text-primary-foreground' : 'border-border-strong',
            )}
          >
            {index < current ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
          </span>
          {t(`new.step.${step}`)}
        </li>
      ))}
    </ol>
  );
}

function Finished({ result, name }: { result: OnboardPartnerResult; name: string }) {
  const { t } = useAppTranslation('partners');
  return (
    <SectionCard title={t('new.done.title', { name })} description={t('new.done.invited', { email: result.ownerEmail })}>
      <div className="flex flex-col gap-4">
        <DescriptionList items={[{ label: t('new.done.address'), value: <span className="break-all">{result.portalUrl}</span> }]} />
        <p className="text-sm text-text-muted">{t('new.done.next')}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to={`/branding/${result.brandId}`}>{t('new.done.brand')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to={`/partners/${result.partnerId}`}>{t('new.done.open')}</Link>
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}

/** `/partners/new` (M44): firm, web address and brand name, owner, review. Nothing is saved before the last step. */
export function NewPartnerPage() {
  const { t } = useAppTranslation(['partners', 'validation', 'common']);
  const navigate = useNavigate();
  const invalidate = useInvalidatePartners();
  const access = usePartnerList({ page: 1, pageSize: 1, search: '' });
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [slugInput, setSlugInput] = useState<string | null>(null);
  const [brandInput, setBrandInput] = useState<string | null>(null);
  const [owner, setOwner] = useState(EMPTY_PERSON);
  const [ownerErrors, setOwnerErrors] = useState<PersonErrors>({});
  const [planId, setPlanId] = useState(NO_PLAN);
  const [planStart, setPlanStart] = useState<'trial' | 'bill_now'>('trial');
  const [tried, setTried] = useState(false);
  const text = usePlanText();
  const plans = useQuery({ queryKey: [...BILLING_KEY, 'plans'], queryFn: ({ signal }) => listPlans(signal), enabled: step >= 3 });
  const sellable = (plans.data ?? []).filter((p) => p.status === 'active' && p.audience === 'partner');
  const plan = sellable.find((p) => p.id === planId);
  const startWith = plan && plan.trialDays === 0 ? 'bill_now' : planStart;

  // Both follow the firm's name until someone types over them.
  const slug = slugInput ?? suggestSlug(name);
  const brandName = brandInput ?? name;
  const slugOk = partnerSlug.safeParse(slug).success;
  const slugCheck = useSlugCheck(slug);

  const create = useMutation({
    mutationFn: () =>
      onboardPartner({
        name: name.trim(),
        ...(registrationNumber.trim() !== '' ? { registrationNumber: registrationNumber.trim() } : {}),
        slug,
        brandName: brandName.trim(),
        owner: trimPerson(owner),
        ...(plan ? { plan: { planId: plan.id, start: startWith } } : {}),
      }),
    onSuccess: () => void invalidate(),
    onError: (e) => {
      // Someone took the address since it was checked: go back to that step.
      if (e instanceof ApiError && e.reason === 'TENANCY_PARTNER_SLUG_TAKEN') setStep(1);
    },
  });

  const required = t('validation:code.REQUIRED');
  const nameError = tried && name.trim() === '' ? required : undefined;
  const brandError = tried && brandName.trim() === '' ? required : undefined;
  const slugError = tried && slug === '' ? required : slug !== '' && !slugOk ? t('partners:new.slugInvalid') : slugCheck.answer?.available === false ? t('partners:new.slugTaken') : undefined;

  const next = () => {
    setTried(true);
    if (step === 0 && name.trim() === '') return;
    if (step === 1 && (brandName.trim() === '' || slugCheck.answer?.available !== true)) return;
    if (step === 2) {
      const errors = checkPerson(owner);
      setOwnerErrors(errors);
      if (Object.keys(errors).length > 0) return;
    }
    if (step === LAST) {
      create.mutate();
      return;
    }
    setTried(false);
    create.reset();
    setStep(step + 1);
  };

  const header = <PageHeader icon={Handshake} title={t('partners:new.title')} description={t('partners:new.description')} />;
  if (access.isPending || access.isError || !access.data.canOnboard) {
    return (
      <PageContainer width="narrow">
        {header}
        {access.isPending ? (
          <Spinner />
        ) : access.isError ? (
          <Alert tone="danger" title={translateApiError(access.error)} />
        ) : (
          <EmptyState title={t('partners:list.cannotAdd')} description={t('partners:list.cannotAddHint')} />
        )}
      </PageContainer>
    );
  }
  if (create.data) {
    return (
      <PageContainer width="narrow">
        {header}
        <Finished result={create.data} name={name.trim()} />
      </PageContainer>
    );
  }

  const stepId = STEPS[step] ?? 'firm';
  return (
    <PageContainer width="narrow">
      {header}
      <StepTrail current={step} />
      <SectionCard title={t(`partners:new.step.${stepId}`)} description={t(`partners:new.stepHint.${stepId}`)}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            next();
          }}
        >
          {create.isError ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
          {step === 0 ? (
            <>
              <FormField label={t('partners:new.name')} required {...(nameError ? { error: nameError } : {})}>
                <Input value={name} maxLength={200} autoFocus onChange={(e) => setName(e.target.value)} />
              </FormField>
              <FormField label={t('partners:new.registration')} hint={t('partners:new.registrationHint')}>
                <Input value={registrationNumber} maxLength={50} onChange={(e) => setRegistrationNumber(e.target.value)} />
              </FormField>
            </>
          ) : null}
          {step === 1 ? (
            <>
              <FormField
                label={t('partners:new.slug')}
                hint={slugCheck.answer ? t('partners:new.slugFree', { url: slugCheck.answer.portalUrl }) : t('partners:new.slugHint')}
                required
                {...(slugError ? { error: slugError } : {})}
              >
                <Input value={slug} maxLength={63} autoFocus onChange={(e) => setSlugInput(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
              </FormField>
              {slugCheck.error ? <Alert tone="danger" title={translateApiError(slugCheck.error)} /> : null}
              <FormField label={t('partners:new.brandName')} hint={t('partners:new.brandNameHint')} required {...(brandError ? { error: brandError } : {})}>
                <Input value={brandName} maxLength={200} onChange={(e) => setBrandInput(e.target.value)} />
              </FormField>
            </>
          ) : null}
          {step === 2 ? <PersonInputs value={owner} errors={ownerErrors} onChange={setOwner} /> : null}
          {step === 3 ? (
            <>
              {plans.isError ? <Alert tone="danger" title={translateApiError(plans.error)} /> : null}
              {plans.isSuccess && sellable.length === 0 ? <Alert tone="info" title={t('partners:new.plan.nothing')} /> : null}
              <FormField label={t('partners:new.plan.label')} hint={t('partners:new.plan.hint')}>
                <Select value={planId} onValueChange={setPlanId} options={[{ value: NO_PLAN, label: t('partners:new.plan.none') }, ...sellable.map((p) => ({ value: p.id, label: `${p.name}: ${text.price(p)}` }))]} />
              </FormField>
              {plan ? (
                <RadioCards
                  aria-label={t('partners:new.plan.start')}
                  value={startWith}
                  onValueChange={(v) => setPlanStart(v as 'trial' | 'bill_now')}
                  options={[
                    { value: 'trial', label: t('partners:new.plan.trial', { count: plan.trialDays }), description: t('partners:new.plan.trialHint'), disabled: plan.trialDays === 0 },
                    { value: 'bill_now', label: t('partners:new.plan.bill'), description: t('partners:new.plan.billHint') },
                  ]}
                />
              ) : null}
            </>
          ) : null}
          {step === LAST ? (
            <DescriptionList
              items={[
                { label: t('partners:new.name'), value: name.trim() },
                { label: t('partners:new.slug'), value: <span className="break-all">{slugCheck.answer?.portalUrl ?? slug}</span> },
                { label: t('partners:new.brandName'), value: brandName.trim() },
                { label: t('partners:new.step.owner'), value: `${owner.fullName.trim()}, ${owner.email.trim()}` },
                { label: t('partners:new.step.plan'), value: plan ? `${plan.name}, ${startWith === 'trial' ? t('partners:new.plan.trial', { count: plan.trialDays }) : t('partners:new.plan.bill')}` : t('partners:new.plan.none') },
              ]}
            />
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={create.isPending}
              onClick={() => {
                setTried(false);
                if (step === 0) navigate('/partners');
                else setStep(step - 1);
              }}
            >
              {step === 0 ? t('common:actions.cancel') : t('partners:new.back')}
            </Button>
            <Button type="submit" loading={create.isPending} disabled={step === 1 && slugOk && !slugCheck.answer}>
              {step === LAST ? t('partners:new.create') : t('partners:new.next')}
            </Button>
          </div>
        </form>
      </SectionCard>
    </PageContainer>
  );
}
