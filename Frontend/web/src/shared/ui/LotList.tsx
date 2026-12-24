import type { LotPickView } from '@books/shared';

import { useAppTranslation } from '../i18n/index.js';
import { formatDate } from '../lib/dates.js';
import { formatQuantity } from '../lib/money.js';

const SHOWN = 20;

/** The batches or serial numbers on a line, under the item's name. Shows nothing when there are none. */
export function LotList({ lots, serial = false }: { lots: readonly LotPickView[] | undefined; /** Serial numbers stand for one unit each, so their quantity is left out. */ serial?: boolean }) {
  const { t } = useAppTranslation('common');
  if (!lots || lots.length === 0) return null;
  const words = lots.slice(0, SHOWN).map((l) =>
    [serial ? l.code : `${l.code} × ${formatQuantity(l.quantity)}`, l.expiryOn ? t('lots.expires', { date: formatDate(l.expiryOn) }) : null].filter(Boolean).join(', '),
  );
  return (
    <span className="block text-xs text-text-muted" data-testid="lot-list">
      {words.join(' · ')}
      {lots.length > SHOWN ? ` ${t('lots.more', { count: lots.length - SHOWN })}` : ''}
    </span>
  );
}
