import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert } from '../../../shared/ui/index.js';
import { hasRoundingDifference } from '../model/settleTarget.js';
import type { SettleArrival } from '../model/settleTarget.js';

/**
 * The banner on a credit or debit note opened by "Settle balance" (T-4214 D3): what it was pre-filled to settle and, only when
 * rounding left a difference, how much.
 */
export function SettlePrefillBanner({ settle }: { settle: SettleArrival | null | undefined }) {
  const { t } = useBankingTranslation();
  if (!settle) return null;
  const amount = formatMoney(settle.target);
  const difference = settle.difference.startsWith('-') ? settle.difference.slice(1) : settle.difference;
  return hasRoundingDifference(settle) && isPositiveMoney(difference) ? (
    <Alert tone="info" title={t('banking:settle.bannerDifference', { amount, difference: formatMoney(difference) })} />
  ) : (
    <Alert tone="success" title={t('banking:settle.banner', { amount })} />
  );
}
