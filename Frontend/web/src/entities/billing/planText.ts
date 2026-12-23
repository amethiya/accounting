import type { BillingInvoiceView, PlanBillingCycle, PlanFeatureKey, PlanLimitKey, SubscriptionState } from '@books/shared';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import type { StatusChipTone } from '../../shared/ui/index.js';

type Bare<K extends string> = K extends `${string}.${infer Rest}` ? Rest : never;

/** `feature.sales` is stored under `features.sales`: a dot separates levels in a translation key. */
const bare = <K extends string>(key: K) => key.slice(key.indexOf('.') + 1) as Bare<K>;
const isZero = (amount: string) => /^0+(\.0+)?$/.test(amount);

export const STATE_TONE: Record<SubscriptionState, StatusChipTone> = {
  trialing: 'info',
  trial_ended: 'danger',
  active: 'success',
  past_due: 'warning',
  suspended: 'danger',
  cancelled: 'neutral',
  ended: 'danger',
};

export type BillDisplayStatus = 'open' | 'overdue' | 'paid' | 'void';
export const BILL_TONE: Record<BillDisplayStatus, StatusChipTone> = { open: 'info', overdue: 'danger', paid: 'success', void: 'neutral' };
export function billStatus(bill: Pick<BillingInvoiceView, 'status' | 'dueOn'>): BillDisplayStatus {
  return bill.status === 'open' && bill.dueOn < todayIso() ? 'overdue' : bill.status;
}

/** Words for plan features, limits and prices. Unknown keys (a newer server) show as they are. */
export function usePlanText() {
  const { t, i18n } = useAppTranslation('billing');
  return {
    feature: (key: string): string => (i18n.exists(`billing:features.${bare(key)}`) ? t(`features.${bare(key as PlanFeatureKey)}`) : key),
    limit: (key: string): string => (i18n.exists(`billing:limits.${bare(key)}`) ? t(`limits.${bare(key as PlanLimitKey)}`) : key),
    price: (p: { basePrice: string; pricePerClient: string; billingCycle: PlanBillingCycle }): string => {
      const per = t(`per.${p.billingCycle}`);
      const base = isZero(p.basePrice) ? null : t('price.base', { amount: formatMoney(p.basePrice), per });
      const perClient = isZero(p.pricePerClient) ? null : t('price.perClient', { amount: formatMoney(p.pricePerClient), per });
      if (base && perClient) return t('price.both', { base, perClient });
      return base ?? perClient ?? t('price.free');
    },
  };
}
