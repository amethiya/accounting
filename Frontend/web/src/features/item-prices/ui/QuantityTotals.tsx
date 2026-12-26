import { quantityTotals } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatQuantity } from '../../../shared/lib/money.js';

/** The quantities on a bill added up under its lines (T-6502). */
export function QuantityTotals({ lines }: { lines: ReadonlyArray<{ quantity: string; unit: string | undefined }> }) {
  const { t } = useAppTranslation('prices');
  const totals = quantityTotals(lines);
  if (totals.length === 0) return null;
  return (
    <span className="text-sm tabular-nums text-text" data-testid="quantity-totals">
      <span className="text-text-muted">{t('totalQuantity')}</span> <span className="font-medium">{totals.map((s) => `${formatQuantity(s.quantity)} ${s.unit}`).join(', ')}</span>
    </span>
  );
}
