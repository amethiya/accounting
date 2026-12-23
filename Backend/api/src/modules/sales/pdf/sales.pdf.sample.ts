import type { CompanyProfile, SalesDocumentDetail, SalesDocumentLineView } from '@books/shared';
import { stateKindOf } from '@books/shared';
import type { TFunction } from 'i18next';

/**
 * The made-up invoice of the designer's preview. It is never stored. No line has a discount, so the choice to leave an
 * empty discount column out can be seen, and it uses every part the designer can switch.
 */
const ID = '00000000-0000-4000-8000-000000000000';
const FALLBACK_STATE = '27';

const LINES = [
  { name: 'sample.itemOne', note: 'sample.itemOneNote', type: 'goods', hsn: '6205', qty: '10', rate: '850', taxable: '8500.00', gst: '5', half: '212.50', total: '8925.00' },
  { name: 'sample.itemTwo', note: null, type: 'goods', hsn: '4203', qty: '5', rate: '600', taxable: '3000.00', gst: '18', half: '270.00', total: '3540.00' },
  { name: 'sample.itemThree', note: null, type: 'service', hsn: '998540', qty: '1', rate: '500', taxable: '500.00', gst: '18', half: '45.00', total: '590.00' },
] as const;

export function sampleInvoice(t: TFunction, profile: CompanyProfile): SalesDocumentDetail {
  const state = profile.stateCode ?? FALLBACK_STATE;
  const today = new Date().toISOString().slice(0, 10);
  const ref = { id: ID, name: '' };
  return {
    id: ID,
    docType: 'sales_invoice',
    number: 'INV/2026-27/00125',
    date: today,
    status: 'posted',
    customer: { id: ID, name: t('sample.customer') },
    placeOfSupply: state,
    grandTotal: '13055.00',
    dueDate: today,
    createdBy: ref,
    createdAt: today,
    issuedAt: today,
    review: null,
    derivedStatus: null,
    version: 1,
    customerSnapshot: { name: t('sample.customer'), gstin: `${state}AAACS1234F1Z5`, stateCode: state, billingAddress: t('sample.address') },
    shipTo: null,
    supplier: { gstin: profile.gstin, stateCode: state },
    taxRegime: 'intra',
    stateHalfLabel: stateKindOf(state) === 'ut' ? 'UTGST' : 'SGST',
    pricesIncludeTax: false,
    salesLedger: null,
    godown: null,
    customerReference: t('sample.reference'),
    customerReferenceDate: today,
    notes: t('sample.notes'),
    terms: null,
    validUntil: null,
    lines: LINES.map((l, i): SalesDocumentLineView => ({
      id: ID,
      lineNo: i + 1,
      lineKind: 'quantity',
      item: { id: ID, name: t(l.name), code: null, unit: 'NOS', itemType: l.type },
      description: l.note ? t(l.note) : null,
      hsnCode: l.hsn,
      godown: null,
      quantity: l.qty,
      rate: l.rate,
      discount: null,
      grossAmount: l.taxable,
      discountAmount: '0.00',
      taxableAmount: l.taxable,
      taxRate: { id: ID, rate: l.gst, cessRate: '0' },
      cgstRate: String(Number(l.gst) / 2),
      cgstAmount: l.half,
      sgstRate: String(Number(l.gst) / 2),
      sgstAmount: l.half,
      igstRate: '0',
      igstAmount: '0.00',
      cessAmount: '0.00',
      lineTotal: l.total,
      source: null,
      fulfilledQuantity: null,
      creditedQuantity: null,
      creditedTaxable: null,
    })),
    totals: {
      grossTotal: '12000.00',
      discountTotal: '0.00',
      taxableTotal: '12000.00',
      cgstTotal: '527.50',
      sgstTotal: '527.50',
      igstTotal: '0.00',
      cessTotal: '0.00',
      roundOff: '0.00',
      grandTotal: '13055.00',
    },
    breakup: [
      { taxRate: '5', cessRate: '0', taxable: '8500.00', cgst: '212.50', sgst: '212.50', igst: '0.00', cess: '0.00' },
      { taxRate: '18', cessRate: '0', taxable: '3500.00', cgst: '315.00', sgst: '315.00', igst: '0.00', cess: '0.00' },
    ],
    issues: { blocking: [], warnings: [] },
    links: { sources: [], targets: [] },
    voucher: null,
    voucherPreview: null,
    voidReason: null,
    copiedFrom: null,
    quotationOutcome: null,
    closedAt: null,
    closeReason: null,
    originalInvoice: null,
    creditNoteKind: null,
    reason: null,
    recurringProfileId: null,
    agent: null,
  };
}
