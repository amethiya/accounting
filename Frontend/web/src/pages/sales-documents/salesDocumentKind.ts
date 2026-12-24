/** The i18n key prefix of each type under `sales:` (T-1312 D7: `sales:quotation.*`, `sales:order.*`, `sales:challan.*`). */
export const KIND_KEY = {
  quotation: 'quotation',
  proforma_invoice: 'proforma',
  sales_order: 'order',
  delivery_challan: 'challan',
} as const;
