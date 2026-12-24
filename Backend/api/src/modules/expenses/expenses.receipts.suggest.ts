import { EXPENSE_VENDOR_BILL_NUMBER_MAX, type ExpenseSuggestion, type ReceiptExtractionView } from '@books/shared';
import { Decimal } from 'decimal.js';

import { RECEIPT_IMPLIED_RATE_TOLERANCE, RECEIPT_LOW_CONFIDENCE, RECEIPT_PARTY_MATCH_MIN } from '../../config/constants.js';
import { similarity } from '../../lib/fuzzy.js';

/**
 * T-1505 D6: turn a raw receipt extraction into a suggested expense. Pure: every input (the company's
 * parties, tax rates and own GSTIN, the category history) is passed in by the service, nothing is read
 * here, and money is `decimal.js` only. A suggestion never creates or posts anything (Q-EXP-19 A).
 */

export interface PartyCandidate {
  id: string;
  name: string;
  legalName: string | null;
  gstin: string | null;
}

export interface TaxRateCandidate {
  id: string;
  name: string;
  rate: string;
  cessRate: string;
}

export interface VendorMatch {
  /** The vendor GSTIN: the first extracted one that is not the company's own, valid checksums first. */
  vendorGstin: string | null;
  party: { id: string; name: string; by: 'gstin' | 'name'; score: number } | null;
}

/** Lower-case, punctuation to spaces, single spaces: the key for name comparison and history lookups. */
export function normaliseVendorName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function pickVendorGstin(gstins: ReceiptExtractionView['gstins'], companyGstin: string | null): string | null {
  const own = companyGstin?.trim().toUpperCase() ?? null;
  const others = gstins.filter((g) => g.value.trim().toUpperCase() !== own);
  const chosen = others.find((g) => g.checksumValid) ?? others[0];
  return chosen ? chosen.value.trim().toUpperCase() : null;
}

/** GSTIN first (exact), then the best fuzzy name match at or above `RECEIPT_PARTY_MATCH_MIN`. */
export function matchVendor(extraction: ReceiptExtractionView, companyGstin: string | null, parties: readonly PartyCandidate[]): VendorMatch {
  const vendorGstin = pickVendorGstin(extraction.gstins, companyGstin);
  if (vendorGstin) {
    const hit = parties.find((p) => p.gstin?.trim().toUpperCase() === vendorGstin);
    if (hit) return { vendorGstin, party: { id: hit.id, name: hit.name, by: 'gstin', score: 1 } };
  }
  const key = extraction.vendorName ? normaliseVendorName(extraction.vendorName) : '';
  if (key !== '') {
    let best: { p: PartyCandidate; score: number } | null = null;
    for (const p of parties) {
      for (const label of [p.name, p.legalName]) {
        if (!label) continue;
        const score = similarity(key, normaliseVendorName(label));
        if (score >= RECEIPT_PARTY_MATCH_MIN && (best === null || score > best.score)) best = { p, score };
      }
    }
    if (best) return { vendorGstin, party: { id: best.p.id, name: best.p.name, by: 'name', score: best.score } };
  }
  return { vendorGstin, party: null };
}

/** D6 tax rate: none without a vendor GSTIN (unregistered vendors charge no GST); exact; else implied within 0.5 points. */
export function matchTaxRate(
  extraction: ReceiptExtractionView,
  vendorGstin: string | null,
  rates: readonly TaxRateCandidate[],
): { id: string; name: string; rate: string; by: 'exact' | 'implied' } | null {
  if (!vendorGstin) return null;
  const plain = rates.filter((r) => new Decimal(r.cessRate).isZero());
  if (extraction.taxRate !== null) {
    const wanted = new Decimal(extraction.taxRate);
    const hit = plain.find((r) => new Decimal(r.rate).equals(wanted));
    if (hit) return { id: hit.id, name: hit.name, rate: hit.rate, by: 'exact' };
  }
  if (extraction.taxAmount !== null && extraction.total !== null) {
    const tax = new Decimal(extraction.taxAmount);
    const base = new Decimal(extraction.total).minus(tax);
    if (extraction.total !== null && new Decimal(extraction.total).gt(tax) && base.gt(0)) {
      const implied = tax.div(base).times(100);
      let best: { r: TaxRateCandidate; gap: Decimal } | null = null;
      for (const r of plain) {
        const gap = new Decimal(r.rate).minus(implied).abs();
        if (gap.lte(RECEIPT_IMPLIED_RATE_TOLERANCE) && (best === null || gap.lt(best.gap))) best = { r, gap };
      }
      if (best) return { id: best.r.id, name: best.r.name, rate: best.r.rate, by: 'implied' };
    }
  }
  return null;
}

/** D6 amount: the total, else subtotal plus tax, else null. Two decimals. */
export function suggestAmount(extraction: ReceiptExtractionView): string | null {
  if (extraction.total !== null) return new Decimal(extraction.total).toFixed(2);
  if (extraction.subtotal !== null && extraction.taxAmount !== null) return new Decimal(extraction.subtotal).plus(extraction.taxAmount).toFixed(2);
  return null;
}

export interface SuggestInput {
  extraction: ReceiptExtractionView;
  vendor: VendorMatch;
  taxRate: ReturnType<typeof matchTaxRate>;
  category: { id: string; name: string } | null;
}

export function buildSuggestion({ extraction, vendor, taxRate, category }: SuggestInput): ExpenseSuggestion {
  const amount = suggestAmount(extraction);
  const billNumber = extraction.invoiceNumber?.trim().slice(0, EXPENSE_VENDOR_BILL_NUMBER_MAX) ?? '';
  const body: ExpenseSuggestion['body'] = {
    pricesIncludeTax: true,
    lines: [{ categoryId: category?.id ?? null, amount, taxRateId: taxRate?.id ?? null }],
  };
  if (extraction.date) {
    body.date = extraction.date;
    body.vendorBillDate = extraction.date;
  }
  if (vendor.party) {
    body.partyId = vendor.party.id;
  } else {
    if (extraction.vendorName?.trim()) body.vendorName = extraction.vendorName.trim();
    if (vendor.vendorGstin) body.vendorGstin = vendor.vendorGstin;
  }
  if (billNumber !== '') body.vendorBillNumber = billNumber;

  const low = new Set<string>();
  const check = (score: number | null, field: string, present: boolean): void => {
    if (present && score !== null && score < RECEIPT_LOW_CONFIDENCE) low.add(field);
  };
  const fc = extraction.fieldConfidence;
  check(fc.vendor, vendor.party ? 'partyId' : 'vendorName', vendor.party !== null || body.vendorName !== undefined);
  check(fc.date, 'date', body.date !== undefined);
  check(fc.date, 'vendorBillDate', body.vendorBillDate !== undefined);
  check(fc.total ?? fc.subtotal, 'amount', amount !== null);
  check(fc.taxAmount, 'taxRateId', taxRate !== null);
  check(fc.invoiceNumber, 'vendorBillNumber', body.vendorBillNumber !== undefined);
  if (vendor.party?.by === 'name') low.add('partyId');
  if (taxRate?.by === 'implied') low.add('taxRateId');

  return {
    body,
    matches: {
      party: vendor.party,
      category: category ? { id: category.id, name: category.name, by: 'history' } : null,
      taxRate,
    },
    lowConfidenceFields: [...low],
  };
}
