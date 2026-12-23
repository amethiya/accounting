import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PLAN_CARDS } from '../shared/config/plans.js';
import { useLocale } from '../shared/lib/useLocale.js';
import { ButtonLink } from '../shared/ui/ButtonLink.js';
import { PageIntro } from '../shared/ui/PageIntro.js';

const POINTS = ['a', 'b', 'c'] as const;
/** The contact form preselects who is asking. */
const AUDIENCE = { business: 'business', practice: 'accountant', partner: 'partner' } as const;

export function PricingPage() {
  const { t } = useTranslation('pages');
  const { to } = useLocale();
  return (
    <>
      <PageIntro title={t('pricing.title')} lead={t('pricing.lead')} />
      <div className="page pb-20 md:pb-28">
        <ul className="grid overflow-hidden rounded-lg border border-border lg:grid-cols-3">
          {PLAN_CARDS.map(({ id, price }) => (
            <li key={id} className="flex flex-col border-b border-border p-6 last:border-0 md:p-8 lg:border-b-0 lg:border-r">
              <h2 className="text-h3 font-semibold">{t(`pricing.plans.${id}.name`)}</h2>
              <p className="mt-2 text-md text-text-muted lg:min-h-16">{t(`pricing.plans.${id}.for`)}</p>
              {price ? <p className="mt-6 text-h2 font-semibold tabular-nums">{price}</p> : null}
              <ul className="mb-8 mt-6 flex flex-col gap-3">
                {POINTS.map((point) => (
                  <li key={point} className="flex gap-3 text-md">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    {t(`pricing.plans.${id}.${point}`)}
                  </li>
                ))}
              </ul>
              <ButtonLink to={`${to('contact')}?for=${AUDIENCE[id]}`} tone="secondary" className="mt-auto">
                {t('pricing.ask')}
              </ButtonLink>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
