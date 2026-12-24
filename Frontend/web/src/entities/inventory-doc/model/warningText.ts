import type { StockWarning } from '@books/shared';

import { i18n } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { lotWarningText } from '../../../shared/lib/lots.js';
import { formatQuantity } from '../../../shared/lib/quantity.js';

type DynamicT = (key: string, options?: object) => string;
const dynamicT = i18n.t.bind(i18n) as unknown as DynamicT;

export interface WarningNames {
  item: (itemId: string) => string | undefined;
  godown: (godownId: string) => string | undefined;
}

/**
 * The words for a stock warning. `STOCK_GOES_NEGATIVE` names the item and godown and the quantity
 * it would drop to (`inventory:warning.STOCK_GOES_NEGATIVE`), the names looked up from the lines the
 * caller already holds; an id it cannot name reads as "an item" / "a godown", never as the raw id.
 */
export function stockWarningText(warning: StockWarning, names?: WarningNames): string {
  const p = warning.params;
  const aboutLots = lotWarningText(warning.code, p);
  if (aboutLots) return aboutLots;
  if (warning.code === 'STOCK_GOES_NEGATIVE') {
    return dynamicT('inventory:warning.STOCK_GOES_NEGATIVE', {
      item: names?.item(String(p.itemId)) ?? dynamicT('inventory:warning.anItem'),
      godown: names?.godown(String(p.godownId)) ?? dynamicT('inventory:warning.aGodown'),
      quantity: formatQuantity(String(p.quantity ?? '0')),
      date: p.date ? formatDate(String(p.date)) : '',
    });
  }
  return i18n.exists(`inventory:warning.${warning.code}`) ? dynamicT(`inventory:warning.${warning.code}`) : dynamicT('inventory:warning.unknown');
}
