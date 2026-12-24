import type { AiBill } from '@books/shared';

import { newSalesLine, trimDecimal } from './form.js';
import type { SalesCustomerOption, SalesLineState } from './form.js';
import { getMaster } from '../../../shared/api/masters.js';

/** Values a new invoice starts from. Nothing is saved until the person saves the form. */
export interface SalesSuggestion {
  customer: SalesCustomerOption | null;
  date: string;
  pricesIncludeTax: boolean;
  lines: SalesLineState[];
}

/** What AI help read or understood, as this form's values (M57). A customer or item that can no longer be opened is left to pick. */
export async function salesSuggestion(bill: AiBill): Promise<SalesSuggestion> {
  const [customer, lines] = await Promise.all([
    bill.party ? getMaster('parties', bill.party.id).catch(() => null) : null,
    Promise.all(
      bill.lines.map(async (line): Promise<SalesLineState> => {
        const item = line.item ? await getMaster('items', line.item.id).catch(() => null) : null;
        const known = item?.ratesVisible.sale && item.saleRate && /[1-9]/.test(item.saleRate) ? item.saleRate : null;
        return {
          ...newSalesLine(),
          readAs: line.text,
          item: item && { id: item.id, name: item.name, code: item.code, unit: item.unit, itemType: item.itemType, hsnCode: item.hsnCode, taxRateId: item.taxRateId, saleRate: known },
          hsnCode: line.hsnCode || (item?.hsnCode ?? ''),
          quantity: line.quantity,
          // No price was said: the item's usual one, which the person sees and can change.
          rate: line.rate || (known ? trimDecimal(known, 2) : ''),
          taxRateId: line.taxRateId ?? item?.taxRateId ?? '',
        };
      }),
    ),
  ]);
  return {
    customer: customer && { id: customer.id, name: customer.name, gstin: customer.gstin, stateCode: customer.stateCode, creditDays: customer.creditDays },
    date: bill.date ?? '',
    pricesIncludeTax: bill.pricesIncludeTax,
    lines,
  };
}
