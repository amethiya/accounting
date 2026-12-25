import {
  BOOK_IMPORT_MAX_DOCUMENTS,
  computePurchaseTax,
  computeSalesTax,
  GST_DOCUMENT_NUMBER_MAX,
  gstinShape,
  isSacCode,
  PARTY_STATES,
  SALES_MAX_LINES,
  type BookImportMapping,
  type BookImportSheetView,
  type CreatePartyBody,
  type ImportBlocker,
  type ImportDocumentTotals,
  type ImportIssue,
  type ImportNotice,
  type UpdatePartyBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import type { DocumentLinePayload, DocumentPayload, NewItemPayload, PartyPayload } from './imports.books.types.js';
import type { Cell, DocumentRow } from './imports.documents.sheets.js';
import { countRows, cut, dateIssue, hasError, issue, stateCodeOf, type DateRules, type Plan, type PlanRow } from './imports.plan.js';
import { seriesOf } from '../../common/number-series.js';
import { financialYearOf } from '../accounting/accounting.rules.js';

/**
 * K3: decides, without touching the database, which invoices and bills a sheet holds, which customers, suppliers and items
 * they need, and what is wrong with each. The amounts are the sheet's: the taxable value of every line is kept to the
 * paisa and the tax is worked out again from it, so a sheet whose own sums are off is noticed.
 */
export interface ExistingDocument {
  date: string;
  total: string;
  /** Still in the books (or waiting as a draft); false for a cancelled one. */
  live: boolean;
}
export interface DocumentContext extends DateRules {
  companyStateCode: string | null;
  companyGstin: string | null;
  inventoryEnabled: boolean;
  roundOffDefault: boolean;
  parties: Array<{ id: string; name: string; gstin: string | null; partyType: 'customer' | 'supplier' | 'both'; stateCode: string; active: boolean }>;
  items: Array<{ id: string; name: string; code: string | null; isService: boolean; hsn: string | null; taxRateId: string | null; active: boolean }>;
  taxRates: Array<{ id: string; rate: string; cessRate: string }>;
  ledgerNames: Set<string>;
  importedKeys: Set<string>;
  /** `<year token>|<number in lower case>` */
  salesNumbers: Map<string, ExistingDocument>;
  /** `<supplier id>|<year token>|<bill number key>` */
  supplierBills: Map<string, ExistingDocument>;
}

type Side = DocumentRow['side'];
type Rate = DocumentContext['taxRates'][number];
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const HUNDRED = new Decimal(100);
/** A sheet that rounds its own way still counts as the same amount. */
const TOLERANCE = ONE;
const STATE_CODES = new Set(PARTY_STATES.map((s) => s.code));
const stateName = (code: string): string => PARTY_STATES.find((s) => s.code === code)?.name ?? code;
const lower = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const billKey = (s: string): string => s.trim().replace(/\s+/g, '').toLowerCase();
const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const near = (a: Decimal, b: Decimal): boolean => a.minus(b).abs().lte(TOLERANCE);
const num = (c: Cell): Decimal | null => (c === 'unreadable' ? null : c);
const CASH_NAME = 'Cash sales';
const NEW_DOCUMENT_NAME: Record<Side, string> = { sales: 'Invoice', purchases: 'Bill' };

const AMOUNT_CELLS = ['rate', 'discountPercent', 'discount', 'taxable', 'gstRate', 'igst', 'cgst', 'sgst', 'cess', 'lineTotal', 'documentTotal'] as const;

interface RawDocument {
  side: Side;
  rows: DocumentRow[];
  date: DocumentRow['date'];
  number: string | null;
  party: string | null;
  gstin: string | null;
  state: string | null;
  /** What two rows of one document disagree on. */
  differs: 'date' | 'party' | null;
}

/** Rows of one document share its number; a row that repeats none of the document's details belongs to the one above. */
function groupRows(rows: DocumentRow[], fyStartMonth: number): RawDocument[] {
  const out: RawDocument[] = [];
  const byKey = new Map<string, RawDocument>();
  let last: RawDocument | null = null;
  for (const r of rows) {
    const continues = last !== null && last.side === r.side && r.date === null && r.party === null && (r.number === null || lower(r.number) === lower(last.number ?? ''));
    let doc: RawDocument | undefined = continues ? last! : undefined;
    const year = r.date !== null && r.date !== 'unreadable' ? financialYearOf(r.date, fyStartMonth).token : '';
    const who = r.gstin ?? lower(r.party ?? '');
    const key = r.number === null ? null : `${r.side}|${year}|${lower(r.number)}${r.side === 'purchases' ? `|${who}` : ''}`;
    if (!doc && key !== null) doc = byKey.get(key);
    if (!doc) {
      doc = { side: r.side, rows: [], date: r.date, number: r.number, party: r.party, gstin: r.gstin, state: r.state, differs: null };
      out.push(doc);
      if (key !== null) byKey.set(key, doc);
    } else {
      if (r.date !== null && r.date !== doc.date) doc.differs ??= 'date';
      if (r.gstin !== null && doc.gstin !== null ? r.gstin !== doc.gstin : r.party !== null && doc.party !== null && lower(r.party) !== lower(doc.party)) doc.differs ??= 'party';
      doc.party ??= r.party;
      doc.gstin ??= r.gstin;
      doc.state ??= r.state;
    }
    doc.rows.push(r);
    last = doc;
  }
  return out;
}

// ------------------------------------------------------------------ parties

interface PlannedParty {
  key: string;
  id: string | null;
  name: string;
  gstin: string | null;
  stateCode: string;
  roles: Set<'customer' | 'supplier'>;
  existing: DocumentContext['parties'][number] | null;
  addsGstin: boolean;
  contact: Partial<CreatePartyBody>;
  stateAssumed: boolean;
  used: boolean;
}

function contactOf(rows: DocumentRow[]): Partial<CreatePartyBody> {
  const first = (field: 'phone' | 'email' | 'address' | 'city' | 'pincode'): string | null => rows.find((r) => r[field] !== null)?.[field] ?? null;
  const [phone, email, address, city, pincode] = [first('phone'), first('email'), first('address'), first('city'), first('pincode')];
  return {
    ...(phone ? { phone } : {}),
    ...(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { email } : {}),
    ...(address ? { addressLine1: address.slice(0, 200) } : {}),
    ...(city ? { city } : {}),
    ...(pincode ? { pincode } : {}),
  };
}

export function buildDocumentPlan(source: DocumentRow[], mapping: BookImportMapping, ctx: DocumentContext, sheets: BookImportSheetView[] = []): Plan {
  const blockers = new Set<ImportBlocker>();
  const notices: ImportNotice[] = [];
  if (sheets.some((s) => s.kind !== 'skip' && s.missing.length > 0) || (sheets.length > 0 && sheets.every((s) => s.kind === 'skip'))) blockers.add('SHEETS_NEED_MATCHING');

  const documents = groupRows(source, ctx.fyStartMonth);
  if (documents.length > 0 && (!ctx.companyStateCode || (!ctx.companyGstin && documents.some((d) => d.side === 'sales')))) blockers.add('COMPANY_GST_MISSING');
  const homeState = ctx.companyStateCode ?? '27';

  const byGstin = new Map(ctx.parties.filter((p) => p.gstin).map((p) => [p.gstin!, p]));
  const byName = new Map(ctx.parties.map((p) => [lower(p.name), p]));
  const itemsByName = new Map([...ctx.items.filter((i) => i.code).map((i) => [lower(i.code!), i] as const), ...ctx.items.map((i) => [lower(i.name), i] as const)]);
  const rateById = new Map(ctx.taxRates.map((r) => [r.id, r]));

  // ---------------------------------------------------------------- parties
  const parties = new Map<string, PlannedParty>();
  /** A customer whose GSTIN is written on some of their rows only; two GSTINs under one name are two parties. */
  const gstinByName = new Map<string, string | null>();
  for (const d of documents) {
    const g = d.party && d.gstin ? gstinShape.safeParse(d.gstin) : null;
    if (!g?.success) continue;
    const name = lower(d.party!);
    gstinByName.set(name, gstinByName.has(name) && gstinByName.get(name) !== g.data ? null : g.data);
  }
  const takenNames = new Set([...ctx.ledgerNames, ...byName.keys()]);

  function partyOf(doc: RawDocument, issues: ImportIssue[]): PlannedParty | null {
    const role = doc.side === 'sales' ? 'customer' : 'supplier';
    let gstin: string | null = null;
    if (doc.gstin) {
      const g = gstinShape.safeParse(doc.gstin);
      if (g.success && STATE_CODES.has(g.data.slice(0, 2))) gstin = g.data;
      else {
        issues.push(issue('PARTY_GSTIN_INVALID', 'error', { gstin: doc.gstin }));
        return null;
      }
    }
    let name = doc.party?.trim() ?? '';
    if (name === '' && !gstin) {
      if (doc.side === 'purchases') {
        issues.push(issue('PARTY_MISSING', 'error'));
        return null;
      }
      name = CASH_NAME;
      issues.push(issue('PARTY_NOT_NAMED', 'warning', { name }));
    }
    if (name === '') name = gstin!;
    gstin ??= byName.has(lower(name)) ? null : (gstinByName.get(lower(name)) ?? null);

    const written = doc.state ? stateCodeOf(doc.state) : null;
    if (doc.state && !written) {
      issues.push(issue('STATE_UNKNOWN', 'error', { state: doc.state }));
      return null;
    }

    const named = byName.get(lower(name)) ?? null;
    // The GSTIN decides who it is; a name alone may be shared by two branches.
    const existing = gstin ? (byGstin.get(gstin) ?? (named && !named.gstin && named.stateCode === gstin.slice(0, 2) ? named : null)) : named;
    const key = existing?.id ?? gstin ?? lower(name);
    let party = parties.get(key);
    if (!party) {
      if (existing && !existing.active) {
        issues.push(issue('PARTY_INACTIVE', 'error', { name: existing.name }));
        return null;
      }
      const stateCode = existing?.stateCode ?? gstin?.slice(0, 2) ?? written ?? homeState;
      let free = existing?.name ?? name;
      if (!existing && takenNames.has(lower(free))) {
        free = gstin ? `${name} (${gstin})` : `${name} (${role})`;
      }
      if (!existing) takenNames.add(lower(free));
      party = {
        key, id: existing?.id ?? null, name: free, gstin: gstin ?? existing?.gstin ?? null, stateCode, roles: new Set(), existing,
        addsGstin: gstin !== null && existing !== null && !existing.gstin, contact: existing ? {} : contactOf(doc.rows), stateAssumed: !existing && !gstin && !written, used: false,
      };
      parties.set(key, party);
    }
    if (!party.existing && lower(party.name) !== lower(name)) issues.push(issue('PARTY_NAME_SHARED', 'warning', { name: party.name }));
    if (party.stateAssumed) issues.push(issue('STATE_ASSUMED', 'warning', { state: stateName(party.stateCode) }));
    if (party.addsGstin) issues.push(issue('PARTY_GSTIN_ADDED', 'warning', { name: party.name, gstin: party.gstin! }));
    if (party.existing && party.existing.partyType !== 'both' && party.existing.partyType !== role) issues.push(issue('PARTY_BECOMES_BOTH', 'warning', { name: party.name }));
    return party;
  }

  // ------------------------------------------------------------------ items
  interface PlannedItem {
    key: string;
    body: NewItemPayload['create'];
    used: boolean;
  }
  const newItems = new Map<string, PlannedItem>();
  /** An item's HSN may be written on only one of its rows. */
  const hsnByItem = new Map<string, string>();
  const hsnOf = (raw: string | null): string | null => {
    if (raw === null) return null;
    let digits = raw.replace(/[\s.]/g, '');
    // Excel drops the zero that chapters 01 to 09 begin with.
    if (/^(\d{3}|\d{5}|\d{7})$/.test(digits)) digits = `0${digits}`;
    return /^\d{4,8}$/.test(digits) ? digits : null;
  };
  for (const r of source) {
    const hsn = hsnOf(r.hsn);
    if (r.item && hsn && !hsnByItem.has(lower(r.item))) hsnByItem.set(lower(r.item), hsn);
  }

  function itemOf(row: DocumentRow, side: Side, rate: Rate, issues: ImportIssue[]): Pick<DocumentLinePayload, 'itemId' | 'itemKey' | 'itemName' | 'hsn'> & { goods: boolean } {
    let hsn = hsnOf(row.hsn);
    if (row.hsn !== null && hsn === null) issues.push(issue('HSN_DROPPED', 'warning', { hsn: row.hsn }));
    const service = (code: string | null): boolean => code?.startsWith('99') === true;
    let name = row.item?.trim().slice(0, 200) ?? null;
    let goods = !service(hsn);
    if (name === null) {
      issues.push(issue('ITEM_NOT_NAMED', 'warning'));
      goods = hsn !== null && !service(hsn);
      name = goods ? `HSN ${hsn}` : `${side === 'sales' ? 'Sales' : 'Purchases'} at ${new Decimal(rate.rate).toFixed()}%`;
    }
    const key = lower(name);
    const existing = itemsByName.get(key);
    if (existing) {
      if (!existing.active) issues.push(issue('ITEM_INACTIVE', 'error', { item: existing.name }));
      if (!existing.isService && !existing.hsn && !hsn) issues.push(issue('ITEM_HSN_NEEDED', 'error', { item: existing.name }));
      return { itemId: existing.id, itemKey: key, itemName: existing.name, hsn: hsn && hsn !== existing.hsn ? hsn : null, goods: !existing.isService };
    }
    hsn ??= hsnByItem.get(key) ?? null;
    if (!newItems.has(key)) {
      const isService = !goods || service(hsn);
      const price = num(row.rate);
      newItems.set(key, {
        key,
        used: false,
        body: {
          name,
          itemType: isService ? 'service' : 'goods',
          unit: (row.unit ?? (isService ? 'OTH' : 'NOS')).trim().toUpperCase().slice(0, 12) || 'NOS',
          ...(hsn && (!isService || isSacCode(hsn)) ? { hsnCode: hsn } : {}),
          taxRateId: rate.id,
          ...(price && price.gt(0) && row.item ? { [side === 'sales' ? 'saleRate' : 'purchaseRate']: price.toFixed(4) } : {}),
        },
      });
    }
    const made = newItems.get(key)!.body;
    if (made.itemType === 'goods' && !made.hsnCode) issues.push(issue('ITEM_HSN_NEEDED', 'error', { item: name }));
    return { itemId: null, itemKey: key, itemName: name, hsn: hsn && hsn !== made.hsnCode ? hsn : null, goods: made.itemType === 'goods' };
  }

  // -------------------------------------------------------------- GST rates
  function rateFor(percent: Decimal, cess: Decimal | null, taxable: Decimal | null, preferred: string | null): Rate | null {
    const same = ctx.taxRates.filter((r) => new Decimal(r.rate).equals(percent));
    if (cess && cess.gt(0) && taxable?.gt(0)) return same.find((r) => near(taxable.times(r.cessRate).div(HUNDRED), cess)) ?? null;
    return same.find((r) => r.id === preferred) ?? same.find((r) => new Decimal(r.cessRate).isZero()) ?? null;
  }
  /** The percent a row says, as one of the company's rates. Excel keeps 18% as 0.18. */
  function writtenRate(cell: Decimal): Decimal {
    if (ctx.taxRates.some((r) => new Decimal(r.rate).equals(cell))) return cell;
    const times = cell.times(HUNDRED);
    return cell.lt(1) && ctx.taxRates.some((r) => new Decimal(r.rate).equals(times)) ? times : cell;
  }
  /** The company's rate whose tax on this value is the tax charged. */
  function rateFromTax(taxable: Decimal, tax: Decimal): Decimal | null {
    const best = [...new Set(ctx.taxRates.map((r) => r.rate))].map((r) => new Decimal(r)).sort((a, b) => taxable.times(a).div(HUNDRED).minus(tax).abs().cmp(taxable.times(b).div(HUNDRED).minus(tax).abs()))[0];
    return best && near(taxable.times(best).div(HUNDRED), tax) ? best : null;
  }

  interface PlannedLine extends DocumentLinePayload {
    rate: string;
    cessRate: string;
    goods: boolean;
    charged: { igst: Decimal; state: Decimal } | null;
    total: Decimal | null;
  }

  function planLine(row: DocumentRow, doc: RawDocument, party: PlannedParty | null, issues: ImportIssue[]): PlannedLine | null {
    const bad = AMOUNT_CELLS.find((f) => row[f] === 'unreadable');
    if (bad) {
      issues.push(issue('AMOUNT_INVALID', 'error'));
      return null;
    }
    if (row.quantity === 'unreadable') {
      issues.push(issue('QUANTITY_INVALID', 'error'));
      return null;
    }
    const values = AMOUNT_CELLS.map((f) => num(row[f])).concat(num(row.quantity));
    if (values.some((v) => v?.isNegative() && !v.isZero())) {
      issues.push(issue('AMOUNT_NEGATIVE', 'error'));
      return null;
    }
    const existing = row.item ? itemsByName.get(lower(row.item)) : undefined;
    // A supplier without a GSTIN charges no tax; under reverse charge the tax is not on the bill.
    const taxOnBill = !(row.reverseCharge || (doc.side === 'purchases' && !party?.gstin));
    const hasTax = [row.igst, row.cgst, row.sgst].some((c) => c !== null);
    const igst = num(row.igst) ?? ZERO;
    const state = (num(row.cgst) ?? ZERO).plus(num(row.sgst) ?? ZERO);
    const tax = igst.plus(state);
    const cess = num(row.cess) ?? ZERO;
    if (doc.side === 'purchases' && party && !party.gstin && !row.reverseCharge && tax.gt(0)) {
      issues.push(issue('SUPPLIER_GSTIN_NEEDED', 'error', { name: party.name }));
      return null;
    }

    const onlyLine = doc.rows.length === 1;
    const total = num(row.lineTotal) ?? (onlyLine ? num(row.documentTotal) : null);
    const quantity = num(row.quantity);
    const price = num(row.rate);
    const gross = quantity?.gt(0) && price ? round2(quantity.times(price)) : null;
    const off = num(row.discountPercent);
    const discount = num(row.discount) ?? (gross && off ? round2(gross.times(off).div(HUNDRED)) : ZERO);
    const base = gross ? gross.minus(discount) : null;

    let taxable = num(row.taxable);
    if (taxable === null && hasTax && total !== null) taxable = total.minus(taxOnBill ? tax.plus(cess) : ZERO);

    // The rate: as written, else from the tax charged, else the item's own.
    const written = num(row.gstRate);
    let percent: Decimal | null = written ? writtenRate(written) : null;
    // Under reverse charge an empty tax only says the supplier did not charge it, not that there is none to pay.
    const taxSaysNothing = doc.side === 'purchases' && row.reverseCharge && tax.isZero();
    if (percent === null && (hasTax || row.hasTaxColumns) && !taxSaysNothing) {
      const on = taxable ?? base;
      percent = tax.isZero() ? ZERO : on ? rateFromTax(on, tax) : null;
      if (percent === null) {
        issues.push(issue('TAX_RATE_UNKNOWN', 'error', { rate: on?.gt(0) ? tax.div(on).times(HUNDRED).toDecimalPlaces(2).toFixed() : '?' }));
        return null;
      }
    }
    let rate: Rate | null;
    if (percent === null) {
      rate = existing?.taxRateId ? (rateById.get(existing.taxRateId) ?? null) : null;
      if (!rate && doc.side === 'purchases' && !taxOnBill && !row.reverseCharge) rate = rateFor(ZERO, null, null, null);
      if (!rate) {
        issues.push(issue('TAX_RATE_MISSING', 'error'));
        return null;
      }
    } else {
      rate = rateFor(percent, cess, taxable ?? base, existing?.taxRateId ?? null);
      if (!rate) {
        issues.push(issue('TAX_RATE_UNKNOWN', 'error', { rate: percent.toFixed() }));
        return null;
      }
    }

    const withTax = taxOnBill ? ONE.plus(new Decimal(rate.rate).plus(rate.cessRate).div(HUNDRED)) : ONE;
    if (taxable === null && base !== null && (total === null || near(base.times(withTax), total))) taxable = base;
    if (taxable === null && total !== null) taxable = round2(total.div(withTax));
    if (taxable === null) {
      issues.push(issue('AMOUNT_MISSING', 'error'));
      return null;
    }
    if (taxable.isNegative()) {
      issues.push(issue('AMOUNT_NEGATIVE', 'error'));
      return null;
    }

    const item = itemOf(row, doc.side, rate, issues);
    if (quantity === null && item.goods && ctx.inventoryEnabled) issues.push(issue('QUANTITY_ASSUMED', 'warning', { item: item.itemName }));
    const units = quantity?.gt(0) ? quantity : ONE;
    return {
      itemId: item.itemId,
      itemKey: item.itemKey,
      itemName: item.itemName,
      hsn: item.hsn,
      goods: item.goods,
      description: cut(row.description, 500),
      quantity: units.toFixed(4),
      ...priceLine(units, price, discount, off, taxable),
      taxRateId: rate.id,
      gstRate: rate.rate,
      cessRate: rate.cessRate,
      taxable: taxable.toFixed(2),
      tax: '0.00',
      reverseCharge: row.reverseCharge && doc.side === 'purchases',
      charged: hasTax && tax.gt(0) ? { igst, state } : null,
      total: num(row.lineTotal),
    };
  }

  // -------------------------------------------------------------- documents
  const fingerprints = new Map<string, number>();
  let already = 0;
  let unnumbered = 0;
  const totals: Record<Side, { count: number; taxable: Decimal; tax: Decimal; total: Decimal }> = {
    sales: { count: 0, taxable: ZERO, tax: ZERO, total: ZERO },
    purchases: { count: 0, taxable: ZERO, tax: ZERO, total: ZERO },
  };
  const yearOf = (d: RawDocument): string => (d.date !== null && d.date !== 'unreadable' ? financialYearOf(d.date, ctx.fyStartMonth).token : '');
  const seriesByYear = new Map<string, ReturnType<typeof seriesOf>>();
  for (const year of new Set(documents.map(yearOf))) {
    seriesByYear.set(year, seriesOf(documents.filter((d) => d.side === 'sales' && d.number !== null && yearOf(d) === year).map((d) => d.number!)));
  }

  function planDocument(doc: RawDocument): { row: PlanRow; use: () => void } {
    const issues: ImportIssue[] = [];
    const add = (list: ImportIssue[]): void => {
      for (const i of list) if (!issues.some((x) => x.code === i.code && JSON.stringify(x.params) === JSON.stringify(i.params))) issues.push(i);
    };
    const date = doc.date === 'unreadable' ? null : doc.date;
    const wrongDay = dateIssue(date, ctx);
    if (wrongDay) issues.push(wrongDay);
    if (doc.differs) issues.push(issue('DOCUMENT_ROWS_DIFFER', 'error', { field: doc.differs }));
    if (doc.rows.length > SALES_MAX_LINES) issues.push(issue('DOCUMENT_TOO_MANY_LINES', 'error', { max: String(SALES_MAX_LINES) }));
    if (doc.number !== null && doc.number.length > 40) issues.push(issue('NUMBER_TOO_LONG', 'error', { max: '40' }));
    else if (doc.side === 'sales' && doc.number !== null && (doc.number.length > GST_DOCUMENT_NUMBER_MAX || !/^[A-Za-z0-9/-]+$/.test(doc.number))) {
      issues.push(issue('NUMBER_OVER_GST_LIMIT', 'warning', { number: doc.number, max: String(GST_DOCUMENT_NUMBER_MAX) }));
    }
    if (doc.number === null) {
      if (doc.side === 'purchases') issues.push(issue('NUMBER_MISSING', 'error'));
      else unnumbered += 1;
    }

    const partyIssues: ImportIssue[] = [];
    const party = partyOf(doc, partyIssues);
    add(partyIssues);
    const lineIssues: ImportIssue[] = [];
    const lines = doc.rows.map((r) => planLine(r, doc, party, lineIssues)).filter((l): l is PlannedLine => l !== null);
    add(lineIssues);

    // Where the sale is taxed: the state written, else where the customer is, unless the tax charged says it was here.
    const written = doc.state ? stateCodeOf(doc.state) : null;
    const charged = lines.reduce((a, l) => ({ igst: a.igst.plus(l.charged?.igst ?? 0), state: a.state.plus(l.charged?.state ?? 0) }), { igst: ZERO, state: ZERO });
    let place = homeState;
    if (doc.side === 'sales') place = written ?? (charged.state.gt(0) ? homeState : (party?.stateCode ?? homeState));

    let result: { regime: 'intra' | 'inter'; taxable: Decimal; tax: Decimal; total: Decimal; lineTaxes: string[] } | null = null;
    const compute = (roundOff: boolean): NonNullable<typeof result> => {
      const inputs = lines.map((l) => ({ kind: 'quantity' as const, quantity: l.quantity, rate: l.rate, discount: l.discount, taxRate: l.gstRate, cessRate: l.cessRate }));
      const base = { placeOfSupply: place, pricesIncludeTax: false, roundOff };
      if (doc.side === 'sales') {
        const r = computeSalesTax({ ...base, supplierStateCode: homeState }, inputs);
        return sum(r.regime, r.totals, r.lines);
      }
      const r = computePurchaseTax(
        { ...base, supplierStateCode: party!.stateCode, supplierRegistered: party!.gstin !== null, recipientRegistered: ctx.companyGstin !== null },
        inputs.map((x, i) => ({ ...x, reverseCharge: lines[i]!.reverseCharge, itcEligibility: 'eligible' as const, itemType: lines[i]!.goods ? ('goods' as const) : ('service' as const) })),
      );
      return sum(r.regime, r.totals, r.lines);
    };
    const sheetTotal = documentTotalOf(doc.rows, lines);
    let roundOff: boolean | null = null;
    if (party && lines.length > 0) {
      result = compute(false);
      if (sheetTotal !== null) {
        if (sheetTotal.equals(result.total)) roundOff = false;
        else if (sheetTotal.equals(result.total.toDecimalPlaces(0, Decimal.ROUND_HALF_UP))) roundOff = true;
      }
      if (roundOff ?? ctx.roundOffDefault) result = compute(true);
      if (charged.igst.gt(0) && charged.state.gt(0)) issues.push(issue('TAX_KIND_DIFFERS', 'error', { charged: 'both' }));
      else if (charged.igst.gt(0) && result.regime === 'intra') issues.push(issue('TAX_KIND_DIFFERS', 'error', { charged: 'igst', state: stateName(place) }));
      else if (charged.state.gt(0) && result.regime === 'inter') issues.push(issue('TAX_KIND_DIFFERS', 'error', { charged: 'cgst', state: stateName(doc.side === 'sales' ? place : party.stateCode) }));
      else if (sheetTotal !== null && sheetTotal.minus(result.total).abs().gt(TOLERANCE)) issues.push(issue('TOTAL_DIFFERS', 'warning', { sheet: sheetTotal.toFixed(2), app: result.total.toFixed(2) }));
      if (!hasError(issues) && result.total.lte(0)) issues.push(issue('AMOUNT_MISSING', 'error'));
      lines.forEach((l, i) => (l.tax = result!.lineTaxes[i]!));
    }

    // Already in the books?
    const year = yearOf(doc);
    const total = result?.total ?? sheetTotal ?? ZERO;
    let skip = false;
    const earlier =
      doc.number === null || year === ''
        ? undefined
        : doc.side === 'sales'
          ? ctx.salesNumbers.get(`${year}|${lower(doc.number)}`)
          : party?.id
            ? ctx.supplierBills.get(`${party.id}|${year}|${billKey(doc.number)}`)
            : undefined;
    if (earlier) {
      if (earlier.live && earlier.date === date && near(new Decimal(earlier.total), total)) skip = true;
      else if (doc.side === 'sales') issues.push(issue('NUMBER_USED', 'error', { number: doc.number! }));
      else if (earlier.live) issues.push(issue('BILL_ENTERED', 'error', { number: doc.number! }));
    }
    const base = createHash('sha256').update(JSON.stringify([doc.side, date, doc.number, party?.key ?? null, lines.map((l) => [l.itemKey, l.quantity, l.taxable, l.gstRate])])).digest('hex');
    const repeat = (fingerprints.get(base) ?? 0) + 1;
    fingerprints.set(base, repeat);
    const sourceKey = `doc:${base}${repeat === 1 ? '' : `#${repeat}`}`;
    // Only an invoice without a number needs this: a number says by itself whether it is in the books.
    if (doc.number === null && ctx.importedKeys.has(sourceKey)) skip = true;

    const failed = hasError(issues) && !skip;
    if (skip) already += 1;
    else if (!failed && result) {
      const t = totals[doc.side];
      totals[doc.side] = { count: t.count + 1, taxable: t.taxable.plus(result.taxable), tax: t.tax.plus(result.tax), total: t.total.plus(result.total) };
    }
    const payload: DocumentPayload = {
      kind: 'document',
      side: doc.side,
      partyId: party?.id ?? null,
      partyKey: party?.key ?? '',
      date: date ?? '',
      number: doc.number,
      series: doc.side === 'sales' && doc.number !== null ? (seriesByYear.get(year)?.get(doc.number) ?? null) : null,
      placeOfSupply: place,
      dueDate: date ? (doc.rows.find((r) => r.dueDate !== null && r.dueDate >= date)?.dueDate ?? null) : null,
      reference: cut(doc.rows.find((r) => r.reference !== null)?.reference ?? null, 60),
      notes: cut(doc.rows.find((r) => r.notes !== null)?.notes ?? null, 1000),
      roundOff,
      sheetTotal: sheetTotal?.toFixed(2) ?? null,
      lines: lines.map(({ goods: _g, charged: _c, total: _t, cessRate: _r, ...l }) => l),
    };
    return {
      row: {
        kind: doc.side === 'sales' ? 'invoice' : 'bill',
        title: doc.number ?? NEW_DOCUMENT_NAME[doc.side],
        detail: cut(party?.name ?? doc.party ?? doc.gstin ?? '', 200) ?? '',
        date,
        amount: total.toFixed(2),
        side: null,
        action: skip ? 'skip' : 'create',
        issues: skip ? [] : issues,
        payload,
        sourceKey,
        targetId: null,
      },
      use: () => {
        if (failed || skip || !party) return;
        party.used = true;
        party.roles.add(doc.side === 'sales' ? 'customer' : 'supplier');
        for (const l of lines) if (l.itemId === null) newItems.get(l.itemKey)!.used = true;
      },
    };
  }

  const planned = blockers.has('COMPANY_GST_MISSING') ? [] : documents.map(planDocument);
  for (const p of planned) p.use();
  const documentRows = planned.map((p) => p.row);

  // ------------------------------------------- what the good documents need
  const partyRows: PlanRow[] = [];
  for (const p of parties.values()) {
    if (!p.used) continue;
    const both = p.roles.size === 2;
    const [role] = p.roles;
    let update: UpdatePartyBody | null = null;
    if (p.existing) {
      const wide = p.existing.partyType !== 'both' && (both || p.existing.partyType !== role);
      update = { ...(wide ? { partyType: 'both' } : {}), ...(p.addsGstin ? { gstin: p.gstin } : {}) };
      if (Object.keys(update).length === 0) continue;
    }
    const partyType = both ? 'both' : role!;
    const payload: PartyPayload = {
      kind: 'party',
      key: p.key,
      create: p.existing ? null : { name: p.name, partyType, stateCode: p.stateCode, ...(p.gstin ? { gstin: p.gstin, pan: p.gstin.slice(2, 12) } : {}), ...p.contact },
      update,
    };
    partyRows.push({
      kind: 'account', title: p.name, detail: p.gstin ?? stateName(p.stateCode), date: null, amount: null, side: null, action: p.existing ? 'match' : 'create', issues: [], payload, sourceKey: null, targetId: p.id,
    });
  }
  const itemRows: PlanRow[] = [...newItems.values()].filter((i) => i.used).map((i) => ({
    kind: 'item', title: i.body.name, detail: i.body.hsnCode ? `HSN ${i.body.hsnCode}` : i.body.unit, date: null, amount: null, side: null, action: 'create', issues: [],
    payload: { kind: 'new_item', key: i.key, create: i.body }, sourceKey: null, targetId: null,
  }));

  const good = documentRows.filter((r) => r.action === 'create' && !hasError(r.issues));
  if (documents.length > BOOK_IMPORT_MAX_DOCUMENTS) blockers.add('TOO_MANY_ENTRIES');
  if (good.length === 0 && blockers.size === 0) blockers.add('NOTHING_TO_IMPORT');
  if (already > 0) notices.push({ code: 'ALREADY_IMPORTED', params: { count: String(already) } });
  if (unnumbered > 0) notices.push({ code: 'APP_GIVES_NUMBERS', params: { count: String(unnumbered) } });

  const dates = documentRows.map((r) => r.date).filter((d): d is string => d !== null).sort();
  const of = (side: Side): ImportDocumentTotals => {
    const t = totals[side];
    return { count: t.count, taxable: t.taxable.toFixed(2), tax: t.tax.toFixed(2), total: t.total.toFixed(2) };
  };
  return {
    rows: [...partyRows, ...itemRows, ...documentRows],
    analysis: {
      companyName: null,
      counts: {
        group: countRows([]), account: countRows(partyRows), item: countRows(itemRows), entry: countRows([]),
        invoice: countRows(documentRows.filter((r) => r.kind === 'invoice')), bill: countRows(documentRows.filter((r) => r.kind === 'bill')),
      },
      entriesByType: [],
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      openingDate: null,
      openingDebit: '0.00',
      openingCredit: '0.00',
      openingStock: '0.00',
      entryTotal: totals.sales.total.plus(totals.purchases.total).toFixed(2),
      groupsToMatch: [],
      accountsToMatch: [],
      voucherTypesToMatch: [],
      sheets,
      blockers: [...blockers],
      notices,
      documents: { sales: of('sales'), purchases: of('purchases') },
    },
  };
}

function sum(
  regime: 'intra' | 'inter',
  t: { taxableTotal: string; cgstTotal: string; sgstTotal: string; igstTotal: string; cessTotal: string; grandTotal: string },
  lines: Array<{ cgstAmount: string; sgstAmount: string; igstAmount: string; cessAmount: string }>,
): { regime: 'intra' | 'inter'; taxable: Decimal; tax: Decimal; total: Decimal; lineTaxes: string[] } {
  return {
    regime,
    taxable: new Decimal(t.taxableTotal),
    tax: new Decimal(t.cgstTotal).plus(t.sgstTotal).plus(t.igstTotal).plus(t.cessTotal),
    total: new Decimal(t.grandTotal),
    lineTaxes: lines.map((l) => new Decimal(l.cgstAmount).plus(l.sgstAmount).plus(l.igstAmount).plus(l.cessAmount).toFixed(2)),
  };
}

/** The document's total as the sheet has it: its own column, else its line totals when every line has one. */
function documentTotalOf(rows: DocumentRow[], lines: Array<{ total: Decimal | null }>): Decimal | null {
  const printed = rows.map((r) => num(r.documentTotal)).filter((v): v is Decimal => v !== null);
  if (printed.length > 0) {
    // Repeated on every row, or split over them.
    return printed.every((v) => v.equals(printed[0]!)) ? printed[0]! : printed.reduce((a, b) => a.plus(b), ZERO);
  }
  return lines.length > 0 && lines.length === rows.length && lines.every((l) => l.total !== null) ? lines.reduce((a, l) => a.plus(l.total!), ZERO) : null;
}

/**
 * Quantity, price and discount that come to exactly the taxable value. The sheet's own price and discount are kept when they
 * agree with it; a price that includes tax, or that was rounded, is worked back from the value.
 */
export function priceLine(quantity: Decimal, price: Decimal | null, discount: Decimal, discountPercent: Decimal | null, taxable: Decimal): Pick<DocumentLinePayload, 'rate' | 'discount'> {
  if (price) {
    const gross = round2(quantity.times(price));
    const net = gross.minus(discount);
    if (net.equals(taxable)) {
      const byPercent = discountPercent && discountPercent.lte(100) && round2(gross.times(discountPercent.toFixed(4)).div(HUNDRED)).equals(discount);
      return { rate: price.toFixed(4), discount: discount.isZero() ? null : byPercent ? { kind: 'percent', value: discountPercent.toFixed(4) } : { kind: 'amount', value: discount.toFixed(2) } };
    }
    if (near(net, taxable) && gross.gte(taxable)) return { rate: price.toFixed(4), discount: { kind: 'amount', value: gross.minus(taxable).toFixed(2) } };
  }
  const rate = taxable.div(quantity).toDecimalPlaces(4, Decimal.ROUND_UP);
  const over = round2(quantity.times(rate)).minus(taxable);
  return { rate: rate.toFixed(4), discount: over.isZero() ? null : { kind: 'amount', value: over.toFixed(2) } };
}

