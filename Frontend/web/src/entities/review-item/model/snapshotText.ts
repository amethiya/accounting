import type { ReviewFieldKind } from '@books/shared';

import { snapshotEnumFor } from './snapshotEnums.js';
import { enumLabel } from '../../../shared/i18n/index.js';
import type { ReviewT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { formatQuantity } from '../../../shared/lib/quantity.js';

type DynamicT = (key: string, options?: object) => string;

/** A snapshot label key (`review.manual_voucher.field.date`) is the `review` namespace's `manual_voucher.field.date`. */
export function snapshotLabelText(t: ReviewT, labelKey: string): string {
  const key = labelKey.startsWith('review.') ? `review:${labelKey.slice('review.'.length)}` : labelKey;
  return (t as unknown as DynamicT)(key, { defaultValue: labelKey });
}

/**
 * The text of a snapshot cell that carries no value. A missing GST rate reads "No GST" (T-4211 D4a: the server stores no English
 * display text for it); every other empty cell shows the server's `display`, or nothing.
 */
export function snapshotEmptyText(t: ReviewT, fieldKey: string, cell: { display?: string | null | undefined } | null | undefined): string {
  if (cell?.display) return cell.display;
  if (cell && fieldKey === 'gstRate') return (t as unknown as DynamicT)('expenses:review.gstRate.none');
  return '';
}

/**
 * One snapshot value as text: the server's render-ready `display` when it sent one, otherwise the
 * raw value formatted by its kind. Money and dates are formatted from their strings, never parsed
 * into numbers. `documentType` selects the per-type enum mapping (`snapshotEnums.ts`).
 */
export function snapshotCellText(
  t: ReviewT,
  kind: ReviewFieldKind,
  fieldKey: string,
  cell: { value: string | null; display?: string | null | undefined } | null | undefined,
  documentType?: string,
): string {
  if (!cell || cell.value === null || cell.value === '') return snapshotEmptyText(t, fieldKey, cell);
  if (cell.display) return cell.display;
  switch (kind) {
    case 'money':
      return formatMoney(cell.value);
    case 'date':
      return formatDate(cell.value);
    case 'number':
      // Stock quantities arrive as NUMERIC(18,4) strings: group and trim them as text, never through Number.
      return fieldKey === 'quantity' ? formatQuantity(cell.value) : cell.value;
    case 'enum': {
      // yes/no flags (prices include tax, reverse charge, advance without GST) read as labels in every document type.
      if (cell.value === 'yes' || cell.value === 'no') return (t as unknown as DynamicT)(`common:${cell.value}`);
      const name = snapshotEnumFor(documentType, fieldKey);
      return name ? enumLabel(t, name, cell.value as never) : cell.value;
    }
    default:
      return cell.value;
  }
}
