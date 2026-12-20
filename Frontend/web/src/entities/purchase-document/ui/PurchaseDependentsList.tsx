import { Link } from 'react-router-dom';

import type { ApiError } from '../../../shared/api/client.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { BILLS_PATH, DEBIT_NOTES_PATH } from '../model/paths.js';

const LINK_CLASS = 'font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The live documents that block a cancel or change (T-4216 D6): the server sends the first five numbers as one
 * ", "-joined string plus how many more there are. A bill or debit note number opens the list searched for it; a
 * draft (sent as "Draft") has no number to search for and stays plain text.
 */
export function PurchaseDependentsList({ error }: { error: ApiError }) {
  const { t } = usePurchaseTranslation();
  const raw = String(error.params?.['numbers'] ?? '');
  const more = Number(error.params?.['more'] ?? 0);
  const type = String(error.params?.['documentType'] ?? '');
  const base = type === 'purchase_bill' ? BILLS_PATH : type === 'debit_note' ? DEBIT_NOTES_PATH : null;
  const numbers = raw.split(', ').filter((n) => n.length > 0);
  if (numbers.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-1">
      {numbers.map((n, i) => {
        const draft = n === 'Draft';
        return (
          <span key={`${n}-${i}`}>
            {base && !draft ? (
              <Link to={`${base}?search=${encodeURIComponent(n)}`} className={LINK_CLASS}>
                {n}
              </Link>
            ) : draft ? (
              t('purchase:list.draft')
            ) : (
              n
            )}
            {i < numbers.length - 1 ? ',' : ''}
          </span>
        );
      })}
      {Number.isFinite(more) && more > 0 ? <span>{t('purchase:dependents.more', { count: more })}</span> : null}
    </span>
  );
}
