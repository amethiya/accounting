import type { SalesInvoiceTemplate } from '@books/shared';

import type { SalesCustomerOption, SalesItemOption, SalesTemplateSeed } from './form.js';
import { newSalesLine, trimDecimal } from './form.js';

/** The masters a saved template's ids resolve to (fetched by id; the template stores ids only). */
export interface TemplateRefs {
  party: { id: string; name: string; gstin: string | null; stateCode: string; creditDays: number | null };
  items: ReadonlyArray<{
    id: string;
    name: string;
    code: string | null;
    unit: string;
    itemType: 'goods' | 'service';
    hsnCode: string | null;
    taxRateId: string | null;
    saleRate: string | null;
    ratesVisible: { sale: boolean };
  }>;
  ledger: { id: string; name: string } | null;
}

/** A saved template as the entry form's starting values (T-1313 D5). */
export function templateSeedFrom(template: SalesInvoiceTemplate, refs: TemplateRefs): SalesTemplateSeed {
  const items = new Map<string, SalesItemOption>(
    refs.items.map((i) => [i.id, { id: i.id, name: i.name, code: i.code, unit: i.unit, itemType: i.itemType, hsnCode: i.hsnCode, taxRateId: i.taxRateId, saleRate: i.ratesVisible.sale ? i.saleRate : null }]),
  );
  const customer: SalesCustomerOption = { id: refs.party.id, name: refs.party.name, gstin: refs.party.gstin, stateCode: refs.party.stateCode, creditDays: refs.party.creditDays };
  return {
    customer,
    placeOfSupply: template.placeOfSupply ?? refs.party.stateCode,
    pricesIncludeTax: template.pricesIncludeTax ?? false,
    shipName: template.shipTo?.name ?? '',
    shipAddress: template.shipTo?.address ?? '',
    shipState: template.shipTo?.stateCode ?? '',
    customerReference: template.customerReference ?? '',
    notes: template.notes ?? '',
    terms: template.terms ?? '',
    salesLedger: template.salesLedgerId ? { id: template.salesLedgerId, name: refs.ledger?.name ?? '' } : null,
    godownId: template.godownId ?? '',
    dueDays: template.dueDays === null || template.dueDays === undefined ? '' : String(template.dueDays),
    lines: template.lines.map((l) => ({
      ...newSalesLine(),
      item: items.get(l.itemId) ?? null,
      description: l.description ?? '',
      hsnCode: l.hsnCode ?? '',
      quantity: trimDecimal(l.quantity),
      rate: trimDecimal(l.rate, 2),
      discountKind: l.discount?.kind ?? 'percent',
      discountValue: l.discount ? trimDecimal(l.discount.value) : '',
      taxRateId: l.taxRateId ?? '',
      godownId: l.godownId ?? '',
    })),
  };
}
