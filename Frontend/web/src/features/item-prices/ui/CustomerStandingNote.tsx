import { useQuery } from '@tanstack/react-query';

import { getCustomerStanding, salesKeys } from '../../../shared/api/sales.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { compareMoney, formatMoney } from '../../../shared/lib/money.js';

/** Under the customer on a new bill: what they owe, and in red what is late (T-6503). Nothing is owed: nothing is shown. */
export function CustomerStandingNote({ customerId, companyId }: { customerId: string; companyId?: string | undefined }) {
  const { t } = useAppTranslation('prices');
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const { data } = useQuery({
    queryKey: salesKeys.standing(companyKey, customerId),
    queryFn: ({ signal }) => getCustomerStanding(customerId, signal, companyId),
    enabled: companyKey !== '',
    staleTime: 60_000,
  });
  if (!data) return null;
  const owes = compareMoney(data.outstanding, '0') === 1;
  if (!owes && data.overdueCount === 0) return null;
  return (
    <span className="flex flex-col text-xs" data-testid="customer-standing">
      {owes ? (
        <span className="text-text-muted">
          {data.creditLimit ? t('owesOf', { amount: formatMoney(data.outstanding), limit: formatMoney(data.creditLimit) }) : t('owes', { amount: formatMoney(data.outstanding) })}
        </span>
      ) : null}
      {data.overdueCount > 0 && data.oldestDueDate ? (
        <span className="font-medium text-danger">{t('late', { count: data.overdueCount, amount: formatMoney(data.overdueAmount), date: formatDate(data.oldestDueDate) })}</span>
      ) : null}
    </span>
  );
}
