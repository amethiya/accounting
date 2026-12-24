import type { AiBill } from '@books/shared';

import { newPurchaseLine } from './form.js';
import type { PurchaseLineState, PurchaseSupplierOption } from './form.js';
import { getMaster } from '../../../shared/api/masters.js';

/** Values a new purchase bill starts from. Nothing is saved until the person saves the form. */
export interface PurchaseSuggestion {
  supplier: PurchaseSupplierOption | null;
  supplierBillNumber: string;
  supplierBillDate: string;
  supplierBillTotal: string;
  pricesIncludeTax: boolean;
  lines: PurchaseLineState[];
}

/** What AI help read, as this form's values (M57). A supplier or item that can no longer be opened is left to pick. */
export async function purchaseSuggestion(bill: AiBill): Promise<PurchaseSuggestion> {
  const [supplier, lines] = await Promise.all([
    bill.party ? getMaster('parties', bill.party.id).catch(() => null) : null,
    Promise.all(
      bill.lines.map(async (line): Promise<PurchaseLineState> => {
        const item = line.item ? await getMaster('items', line.item.id).catch(() => null) : null;
        const known = item?.ratesVisible.cost ? item.purchaseRate : null;
        return {
          ...newPurchaseLine(),
          readAs: line.text,
          item: item && { id: item.id, name: item.name, code: item.code, unit: item.unit, itemType: item.itemType, hsnCode: item.hsnCode, taxRateId: item.taxRateId, purchaseRate: known },
          hsnCode: line.hsnCode || (item?.hsnCode ?? ''),
          quantity: line.quantity,
          rate: line.rate,
          taxRateId: line.taxRateId ?? item?.taxRateId ?? '',
        };
      }),
    ),
  ]);
  return {
    supplier: supplier && { id: supplier.id, name: supplier.name, gstin: supplier.gstin, stateCode: supplier.stateCode, creditDays: supplier.creditDays },
    supplierBillNumber: bill.number,
    supplierBillDate: bill.date ?? '',
    supplierBillTotal: bill.total,
    pricesIncludeTax: bill.pricesIncludeTax,
    lines,
  };
}
