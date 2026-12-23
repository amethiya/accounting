import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { COMING_SOON, PLAN_PERIOD, PLAN_TAX, PLANS } from '../shared/config/plans.js';
import { useLocale } from '../shared/lib/useLocale.js';
import { ButtonLink } from '../shared/ui/ButtonLink.js';
import { PageIntro } from '../shared/ui/PageIntro.js';

const POINTS = ['a', 'b', 'c'] as const;
/** Who uses the product, and what the contact form preselects for them. */
const USES = [
  { id: 'business', audience: 'business' },
  { id: 'practice', audience: 'accountant' },
  { id: 'partner', audience: 'partner' },
] as const;
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export function PricingPage() {
  const { t } = useTranslation('pages');
  const { to } = useLocale();
  return (
    <>
      <PageIntro title={t('pricing.title')} lead={t('pricing.lead')} />
      <div className="page pb-20 md:pb-28">
        <ul className="grid overflow-hidden rounded-lg border border-border md:grid-cols-2">
          {PLANS.map((plan) => (
            <li key={plan.id} className="flex flex-col border-b border-border p-6 last:border-0 md:border-b-0 md:border-r md:p-8">
              <h2 className="text-h3 font-semibold">{t(`pricing.plans.${plan.id}`)}</h2>
              <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
                <span className="text-h1 font-semibold tabular-nums">{rupees.format(plan.rupees)}</span>
                <span className="text-md text-text-muted">{t(`pricing.period.${PLAN_PERIOD}`)}</span>
              </p>
              <p className="mt-1 text-md text-text-muted">{t(`pricing.tax.${PLAN_TAX}`)}</p>
              <ul className="mb-8 mt-6 flex flex-col gap-3">
                {plan.includes.map((feature) => (
                  <li key={feature} className="flex gap-3 text-md">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    <span>
                      {t(`pricing.includes.${feature}`)}
                      {COMING_SOON.includes(feature) ? <span className="text-text-muted">{` (${t('pricing.soon')})`}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
              <ButtonLink to={to('contact')} tone="secondary" className="mt-auto">
                {t('pricing.ask')}
              </ButtonLink>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-md text-text-muted">{t('pricing.note')}</p>

        <h2 className="mt-20 text-h2 font-semibold">{t('pricing.usesTitle')}</h2>
        <ul className="mt-8 grid gap-10 lg:grid-cols-3">
          {USES.map(({ id, audience }) => (
            <li key={id} className="flex flex-col border-t border-border pt-6">
              <h3 className="text-h3 font-semibold">{t(`pricing.uses.${id}.name`)}</h3>
              <p className="mt-2 text-md text-text-muted lg:min-h-16">{t(`pricing.uses.${id}.for`)}</p>
              <ul className="mb-4 mt-6 flex flex-col gap-3">
                {POINTS.map((point) => (
                  <li key={point} className="flex gap-3 text-md">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    {t(`pricing.uses.${id}.${point}`)}
                  </li>
                ))}
              </ul>
              <ButtonLink to={`${to('contact')}?for=${audience}`} tone="secondary" className="mt-auto self-start">
                {t(`pricing.uses.${id}.ask`)}
              </ButtonLink>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
