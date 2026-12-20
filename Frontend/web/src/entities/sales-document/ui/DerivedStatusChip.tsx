import type { SalesDocType } from '@books/shared';

import { i18n, useSalesTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { StatusChip } from '../../../shared/ui/index.js';

/**
 * The outcome or fulfilment word of a quotation, order or challan (T-1312 D2): Open · Accepted · Declined · Expired ·
 * Converted; Open · Partly delivered · Fulfilled · Closed; Not invoiced · Partly invoiced · Invoiced. A value with no
 * label reads as the raw value; a document with no derived status (a draft) shows a dash. Colour plus the word.
 */
export function DerivedStatusChip({ type, value }: { type: SalesDocType; value: string | null }) {
  const { t } = useSalesTranslation();
  if (!value) return <span className="text-text-subtle">—</span>;
  const key = `enums:salesDerivedStatus.${type}.${value}`;
  return <StatusChip tone={statusTone('salesDerived', value)}>{i18n.exists(key) ? (t as unknown as (k: string) => string)(key) : value}</StatusChip>;
}
