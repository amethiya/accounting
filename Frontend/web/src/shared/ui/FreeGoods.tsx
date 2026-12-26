import { useAppTranslation } from '../i18n/index.js';
import { formatQuantity } from '../lib/money.js';

/** "+ 1 free" under a line's quantity on a finished document; nothing when no goods were free. */
export function FreeGoods({ line }: { line: { freeQuantity?: string | undefined } }) {
  const { t } = useAppTranslation('common');
  if (!/[1-9]/.test(line.freeQuantity ?? '')) return null;
  return <span className="block text-xs text-text-muted">{t('lineUnits.plusFree', { quantity: formatQuantity(line.freeQuantity ?? '0') })}</span>;
}
