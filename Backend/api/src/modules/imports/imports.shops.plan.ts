import {
  BOOK_IMPORT_MAX_VOUCHERS,
  gstinShape,
  PARTY_STATES,
  SHOP_GSTIN_RE,
  SHOP_PLATFORM_NAMES,
  type BookImportMapping,
  type ImportBlocker,
  type ImportIssue,
  type ImportNotice,
  type ImportShopMapping,
  type ShopMonthTotals,
  type ShopPlatform,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import type { ShopDocumentPayload } from './imports.books.types.js';
import type { Cell } from './imports.documents.sheets.js';
import { countRows, cut, dateIssue, hasError, issue, stateCodeOf, type DateRules, type Plan, type PlanRow } from './imports.plan.js';
import type { ShopRead, ShopRow } from './imports.shops.readers.js';
import { financialYearOf } from '../accounting/accounting.rules.js';

/**
 * K15: turns the rows of a shop's files into the shop's own documents. The tax is what the shop charged and is kept as it
 * is; what is worked out here is which rows make one document, the rate behind the tax, and what is wrong with it.
 */
export interface ShopContext extends DateRules {
  companyStateCode: string | null;
  companyGstin: string | null;
  /** The company's GST rates, as percents. */
  taxRates: string[];
  shops: Array<{ id: string; platform: ShopPlatform; name: string; gstin: string | null }>;
  /** Shop id -> the documents the app already holds, by identity. */
  held: Map<string, Map<string, { total: string; status: 'posted' | 'cancelled' }>>;
}

type Head = 'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess';
const HEADS: Head[] = ['taxable', 'igst', 'cgst', 'sgst', 'cess'];
type Heads = Record<Head, Decimal>;
const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);
const none = (): Heads => ({ taxable: ZERO, igst: ZERO, cgst: ZERO, sgst: ZERO, cess: ZERO });
const plus = (a: Heads, b: Heads): Heads => ({ taxable: a.taxable.plus(b.taxable), igst: a.igst.plus(b.igst), cgst: a.cgst.plus(b.cgst), sgst: a.sgst.plus(b.sgst), cess: a.cess.plus(b.cess) });
const totalOf = (h: Heads): Decimal => HEADS.reduce((a, k) => a.plus(h[k]), ZERO);
const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const lower = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const num = (c: Cell): Decimal | null => (c === 'unreadable' ? null : c);
const near = (a: Decimal, b: Decimal, by: Decimal.Value = 1): boolean => a.minus(b).abs().lte(by);
const stateName = (code: string): string => PARTY_STATES.find((s) => s.code === code)?.name ?? code;

interface RawDocument {
  type: 'invoice' | 'credit_note';
  cancelled: boolean;
  takenBack: boolean;
  first: ShopRow;
  number: string | null;
  rows: ShopRow[];
}

const isBack = (r: ShopRow): boolean => r.kind === 'return' || (r.kind === 'auto' && (num(r.taxable) ?? num(r.total) ?? ZERO).isNegative());

/** Rows of one document share its number; without a number they share the order. */
function groupRows(rows: ShopRow[]): RawDocument[] {
  const out: RawDocument[] = [];
  const byKey = new Map<string, RawDocument>();
  for (const r of rows) {
    const type = isBack(r) ? 'credit_note' : 'invoice';
    const cancelled = r.kind === 'cancelled';
    const takenBack = r.kind === 'taken_back';
    // A return that was called off may repeat the number of the sale it brings back: it is no new invoice.
    const number = takenBack ? null : (r.number ?? (r.kind === 'auto' && type === 'credit_note' ? r.originalNumber : null));
    const ref = number !== null ? `n:${lower(number)}` : r.orderRef !== null ? `o:${lower(r.orderRef)}` : null;
    const key = ref === null ? null : `${type}|${takenBack}|${cancelled}|${ref}`;
    let doc = key === null ? undefined : byKey.get(key);
    if (!doc) {
      doc = { type, cancelled, takenBack, first: r, number, rows: [] };
      out.push(doc);
      if (key !== null) byKey.set(key, doc);
    }
    doc.rows.push(r);
  }
  // Amazon lists a cancelled shipment under the number of the invoice that stands: the number was used after all.
  const used = new Set(out.filter((d) => d.type === 'invoice' && !d.cancelled && d.number !== null).map((d) => lower(d.number!)));
  return out.filter((d) => !d.cancelled || (d.number !== null && !used.has(lower(d.number))));
}

export function buildShopPlan(read: ShopRead, mapping: BookImportMapping, ctx: ShopContext): Plan {
  const blockers = new Set<ImportBlocker>();
  const notices: ImportNotice[] = [];
  const notice = (code: ImportNotice['code'], params?: Record<string, string>): void => void notices.push({ code, ...(params ? { params } : {}) });

  if (read.recognised === null && (read.sheets.some((s) => s.kind !== 'skip' && s.missing.length > 0) || (read.sheets.length > 0 && read.sheets.every((s) => s.kind === 'skip')))) blockers.add('SHEETS_NEED_MATCHING');
  if (read.mixed) blockers.add('SHOPS_MIXED');
  if (read.incomplete) blockers.add('SHOP_FILE_INCOMPLETE');
  if (!ctx.companyStateCode || !ctx.companyGstin) blockers.add('COMPANY_GST_MISSING');
  const homeState = ctx.companyStateCode ?? '27';

  // -------------------------------------------------------------- which shop
  const found = read.gstinFound !== null && SHOP_GSTIN_RE.test(read.gstinFound) ? read.gstinFound : null;
  let shop: ImportShopMapping | null = mapping.shop;
  if (!shop && read.recognised && read.recognised !== 'other') {
    const before = ctx.shops.filter((s) => s.platform === read.recognised);
    shop = { platform: read.recognised, name: before[0]?.name ?? SHOP_PLATFORM_NAMES[read.recognised], gstin: before[0]?.gstin ?? null };
  }
  const known = shop ? ctx.shops.find((s) => lower(s.name) === lower(shop!.name)) : undefined;
  if (shop) shop = { ...shop, gstin: shop.gstin ?? known?.gstin ?? found };
  if (!shop) blockers.add('SHOP_NOT_CHOSEN');
  else if (!shop.gstin) notice('SHOP_GSTIN_MISSING', { shop: shop.name });
  const held = (known && ctx.held.get(known.id)) ?? new Map<string, { total: string; status: string }>();

  // ------------------------------------------------------------------- rows
  // A seller registered in several states gets one file for all of them.
  const others = new Set<string>();
  const rows = read.rows.filter((r) => {
    if (r.sellerGstin === null || ctx.companyGstin === null || r.sellerGstin.toUpperCase() === ctx.companyGstin) return true;
    others.add(r.sellerGstin.toUpperCase());
    return false;
  });
  if (others.size > 0) notice('SHOP_OTHER_GSTIN', { count: String(read.rows.length - rows.length), gstin: [...others].join(', ') });

  const rates = [...new Set(ctx.taxRates.map((r) => new Decimal(r).toString()))].map((r) => new Decimal(r));
  /** The company's rate behind the tax charged; the rate written in the file wins while the tax agrees with it. */
  function rateOf(taxable: Decimal, tax: Decimal, written: Decimal | null): Decimal | null {
    const off = (r: Decimal): Decimal => taxable.abs().times(r).div(HUNDRED).minus(tax.abs()).abs();
    const told = written === null ? undefined : rates.find((r) => near(r, written, '0.005'));
    if (told && off(told).lte(1)) return told;
    if (tax.isZero()) return rates.find((r) => r.isZero()) ?? ZERO;
    const best = [...rates].sort((a, b) => off(a).cmp(off(b)))[0];
    return best && off(best).lte(1) ? best : null;
  }

  interface Line extends Heads {
    item: string;
    hsn: string | null;
    quantity: Decimal;
    rate: Decimal;
  }

  function planRow(r: ShopRow, back: boolean, inter: boolean, issues: ImportIssue[]): { line: Line; odd: boolean; missingHsn: boolean } | null {
    const cells = [r.quantity, r.taxable, r.rate, r.igst, r.cgst, r.sgst, r.cess, r.tax, r.total];
    if (cells.includes('unreadable')) {
      issues.push(issue('AMOUNT_INVALID', 'error'));
      return null;
    }
    const written = num(r.rate);
    let taxable = num(r.taxable);
    if (taxable === null && num(r.total) !== null && written !== null) taxable = num(r.total)!.times(HUNDRED).div(HUNDRED.plus(written));
    if (taxable === null) {
      issues.push(issue('AMOUNT_MISSING', 'error'));
      return null;
    }
    let [igst, cgst, sgst] = [num(r.igst), num(r.cgst), num(r.sgst)];
    const cess = num(r.cess) ?? ZERO;
    if (igst === null && cgst === null && sgst === null) {
      // One amount of tax, or only a rate: the state decides which tax it is.
      const tax = num(r.tax) ?? (written !== null ? taxable.times(written).div(HUNDRED) : num(r.total) !== null ? num(r.total)!.minus(taxable).minus(cess) : null);
      if (tax === null) {
        issues.push(issue('TAX_RATE_MISSING', 'error'));
        return null;
      }
      const half = round2(tax.div(2));
      [igst, cgst, sgst] = inter ? [tax, ZERO, ZERO] : [ZERO, half, half];
    }
    const line: Heads = { taxable: round2(taxable), igst: round2(igst ?? ZERO), cgst: round2(cgst ?? ZERO), sgst: round2(sgst ?? ZERO), cess: round2(cess) };
    const tax = line.igst.plus(line.cgst).plus(line.sgst);
    const rate = rateOf(line.taxable, tax, written);
    if (rate === null) {
      issues.push(issue('TAX_RATE_UNKNOWN', 'error', { rate: line.taxable.isZero() ? '?' : tax.div(line.taxable).times(HUNDRED).abs().toDecimalPlaces(2).toFixed() }));
      return null;
    }
    let hsn = r.hsn?.replace(/[\s.]/g, '') ?? null;
    // Excel drops the zero that chapters 01 to 09 begin with.
    if (hsn !== null && /^(\d{3}|\d{5}|\d{7})$/.test(hsn)) hsn = `0${hsn}`;
    if (hsn !== null && !/^\d{4,8}$/.test(hsn)) hsn = null;
    // Shops write what came back as minus or as plus: it is stored as an amount that came back.
    const turn = back && line.taxable.isNegative() ? -1 : 1;
    for (const h of HEADS) line[h] = line[h].times(turn);
    return {
      line: { ...line, item: r.item?.slice(0, 200) ?? (hsn ? `HSN ${hsn}` : `Sales at ${rate.toFixed()}%`), hsn, quantity: (num(r.quantity) ?? ZERO).abs(), rate },
      odd: line.igst.abs().gt(0) && line.cgst.plus(line.sgst).abs().gt(0),
      missingHsn: hsn === null,
    };
  }

  /** One line per item, HSN and rate; a discount written as a row of its own is taken off the goods of its rate. */
  function joinLines(lines: Line[]): Line[] | null {
    const by = (key: (l: Line) => string): Line[] => {
      const map = new Map<string, Line>();
      for (const l of lines) {
        const at = map.get(key(l));
        map.set(key(l), at ? { ...(at.taxable.gte(l.taxable) ? at : l), ...plus(at, l), quantity: at.quantity.plus(l.quantity) } : l);
      }
      return [...map.values()];
    };
    const good = (list: Line[]): boolean => list.every((l) => HEADS.every((h) => l[h].gte(0)));
    const fine = by((l) => `${l.item}|${l.hsn}|${l.rate}`);
    if (good(fine)) return fine;
    const coarse = by((l) => String(l.rate));
    return good(coarse) ? coarse : null;
  }

  // -------------------------------------------------------------- documents
  let already = 0;
  let empty = 0;
  let unnumbered = 0;
  let missingNumbers = 0;
  let tcs = ZERO;
  const months = new Map<string, { invoices: number; returns: number; cancelled: number; sales: Heads; returned: Heads }>();
  const seen = new Map<string, number>();
  const usedStates = (r: ShopRow): string[] => r.states.map((s) => stateCodeOf(s)).filter((s): s is string => s !== null);

  function planDocument(doc: RawDocument): PlanRow | null {
    const issues: ImportIssue[] = [];
    const { first } = doc;
    const date = first.date === 'unreadable' ? null : first.date;
    const wrongDay = dateIssue(date, ctx);
    if (wrongDay) issues.push(wrongDay);
    if (doc.number !== null && doc.number.length > 60) issues.push(issue('NUMBER_TOO_LONG', 'error', { max: '60' }));

    // The tax charged says which kind of sale it was; the shop's word is kept, and noticed when the state says otherwise.
    const charged = doc.rows.reduce((a, r) => ({ inter: a.inter.plus((num(r.igst) ?? ZERO).abs()), intra: a.intra.plus((num(r.cgst) ?? ZERO).abs()).plus((num(r.sgst) ?? ZERO).abs()) }), { inter: ZERO, intra: ZERO });
    const written = first.states.length > 0;
    const states = usedStates(first);
    if (written && states.length === 0 && !doc.cancelled) issues.push(issue('STATE_UNKNOWN', 'error', { state: first.states[0]! }));
    let regime: 'intra' | 'inter' | null = charged.inter.gt(0) ? 'inter' : charged.intra.gt(0) ? 'intra' : null;
    let place = (regime === null ? undefined : states.find((s) => (s === homeState) === (regime === 'intra'))) ?? states[0];
    if (place === undefined) {
      if (!written && !doc.cancelled && regime !== 'intra') issues.push(issue('STATE_UNKNOWN', 'error', { state: '?' }));
      place = homeState;
    }
    regime ??= place === homeState ? 'intra' : 'inter';
    if (!hasError(issues) && (place === homeState) !== (regime === 'intra')) issues.push(issue('SHOP_TAX_KIND_ODD', 'warning', { state: stateName(place) }));

    let gstin: string | null = null;
    if (first.buyerGstin) {
      const g = gstinShape.safeParse(first.buyerGstin);
      if (g.success) gstin = g.data;
      else issues.push(issue('GSTIN_DROPPED', 'warning', { gstin: first.buyerGstin }));
    }

    let lines: Line[] = [];
    if (!doc.cancelled) {
      const lineIssues: ImportIssue[] = [];
      const planned = doc.rows.map((r) => planRow(r, doc.type === 'credit_note', regime === 'inter', lineIssues)).filter((l): l is NonNullable<typeof l> => l !== null);
      for (const i of lineIssues) if (!issues.some((x) => x.code === i.code)) issues.push(i);
      if (planned.some((p) => p.odd) || (charged.inter.gt(0) && charged.intra.gt(0))) issues.push(issue('TAX_KIND_DIFFERS', 'error', { charged: 'both' }));
      if (planned.some((p) => p.missingHsn)) issues.push(issue('ITEM_HSN_MISSING', 'warning'));
      const joined = joinLines(planned.map((p) => p.line));
      if (joined === null) issues.push(issue('AMOUNT_NEGATIVE', 'error'));
      lines = joined ?? [];
    }
    if (doc.takenBack) issues.push(issue('SHOP_RETURN_TAKEN_BACK', 'warning'));
    const heads = lines.reduce((a, l) => plus(a, l), none());
    const total = totalOf(heads);
    // Free of charge, or cancelled before it was billed: nothing for the books or the returns.
    if (!doc.cancelled && !hasError(issues) && total.isZero()) {
      empty += 1;
      return null;
    }
    if (doc.number === null && !doc.takenBack) unnumbered += 1;

    // The same document in a second file is found by its number and year, or by its order.
    const year = date ? financialYearOf(date, ctx.fyStartMonth).token : '';
    const kind = doc.takenBack ? 'taken_back' : doc.type;
    let identity = doc.number !== null ? `${kind}|${year}|${lower(doc.number)}` : first.orderRef !== null ? `${kind}|order|${lower(first.orderRef)}` : '';
    if (identity === '') {
      const base = `${kind}|${createHash('sha256').update(JSON.stringify([date, place, first.buyer, lines.map((l) => [l.item, l.hsn, l.quantity, l.taxable, l.rate])])).digest('hex').slice(0, 32)}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      identity = n === 1 ? base : `${base}#${n}`;
    }
    const before = held.get(identity);
    const skip = before !== undefined && (doc.cancelled || (before.status === 'posted' && near(new Decimal(before.total), total)));
    if (before && !skip) issues.push(issue('NUMBER_USED', 'error', { number: doc.number ?? first.orderRef ?? '' }));

    const failed = hasError(issues) && !skip;
    if (skip) already += 1;
    else if (!failed) {
      const m = months.get(date!.slice(0, 7)) ?? { invoices: 0, returns: 0, cancelled: 0, sales: none(), returned: none() };
      if (doc.cancelled) m.cancelled += 1;
      else if (doc.type === 'invoice') Object.assign(m, { invoices: m.invoices + 1, sales: plus(m.sales, heads) });
      else Object.assign(m, { returns: m.returns + 1, returned: plus(m.returned, heads) });
      months.set(date!.slice(0, 7), m);
      if (doc.number === null) missingNumbers += 1;
      tcs = doc.rows.reduce((a, r) => a.plus(doc.type === 'credit_note' ? r.tcs.abs().negated() : r.tcs.abs()), tcs);
    }

    const payload: ShopDocumentPayload = {
      kind: 'shop_document',
      docType: doc.type,
      status: doc.cancelled ? 'cancelled' : 'posted',
      identity,
      number: doc.number,
      date: date ?? '',
      orderRef: cut(first.orderRef, 100),
      buyerGstin: gstin,
      buyerName: cut(first.buyer, 200),
      placeOfSupply: place,
      supplierStateCode: homeState,
      taxRegime: regime,
      originalNumber: doc.type === 'credit_note' && first.originalNumber !== doc.number ? cut(first.originalNumber, 60) : null,
      originalDate: doc.type === 'credit_note' && first.originalNumber !== null && first.originalNumber !== doc.number && first.originalDate !== null && first.originalDate !== 'unreadable' && date !== null && first.originalDate <= date ? first.originalDate : null,
      taxable: heads.taxable.toFixed(2),
      igst: heads.igst.toFixed(2),
      cgst: heads.cgst.toFixed(2),
      sgst: heads.sgst.toFixed(2),
      cess: heads.cess.toFixed(2),
      total: total.toFixed(2),
      lines: lines.map((l) => ({
        itemName: l.item, hsn: l.hsn, quantity: l.quantity.toFixed(4), taxRate: l.rate.toFixed(), taxable: l.taxable.toFixed(2), igst: l.igst.toFixed(2), cgst: l.cgst.toFixed(2), sgst: l.sgst.toFixed(2), cess: l.cess.toFixed(2),
      })),
    };
    return {
      kind: 'shop',
      title: doc.number ?? first.orderRef ?? '',
      detail: doc.cancelled ? 'cancelled' : doc.type,
      date,
      amount: total.toFixed(2),
      side: null,
      action: skip ? 'skip' : 'create',
      issues: skip ? [] : issues,
      payload,
      sourceKey: `shop:${createHash('sha256').update(`${lower(shop?.name ?? '')}|${identity}`).digest('hex')}`,
      targetId: null,
    };
  }

  const documents = blockers.has('COMPANY_GST_MISSING') || blockers.has('SHOPS_MIXED') ? [] : groupRows(rows);
  const planned = documents.map(planDocument).filter((r): r is PlanRow => r !== null);
  const good = planned.filter((r) => r.action === 'create' && !hasError(r.issues));
  if (documents.length > BOOK_IMPORT_MAX_VOUCHERS) blockers.add('TOO_MANY_ENTRIES');
  if (good.length === 0 && blockers.size === 0) blockers.add('NOTHING_TO_IMPORT');

  if (already > 0) notice('ALREADY_IMPORTED', { count: String(already) });
  if (unnumbered > 0 && missingNumbers > 0) notice('SHOP_NUMBERS_MISSING', { count: String(missingNumbers) });
  if (read.cashBack) notice('SHOP_CASHBACK_NOT_READ');
  if (read.notSales + empty > 0) notice('SHOP_ROWS_NOT_SALES', { count: String(read.notSales + empty) });
  if (read.recognised && read.recognised !== 'other') notice('SHOP_FORMAT_FROM_GUIDE', { shop: SHOP_PLATFORM_NAMES[read.recognised] });

  const text = (h: Heads): ShopMonthTotals['sales'] => ({ taxable: h.taxable.toFixed(2), igst: h.igst.toFixed(2), cgst: h.cgst.toFixed(2), sgst: h.sgst.toFixed(2), cess: h.cess.toFixed(2) });
  const monthTotals = [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dates = planned.map((r) => r.date).filter((d): d is string => d !== null).sort();
  return {
    rows: planned,
    analysis: {
      companyName: null,
      counts: { group: countRows([]), account: countRows([]), item: countRows([]), entry: countRows([]), shop: countRows(planned) },
      entriesByType: [],
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      openingDate: null,
      openingDebit: '0.00',
      openingCredit: '0.00',
      openingStock: '0.00',
      entryTotal: monthTotals.reduce((a, [, m]) => a.plus(totalOf(m.sales)).minus(totalOf(m.returned)), ZERO).toFixed(2),
      groupsToMatch: [],
      accountsToMatch: [],
      voucherTypesToMatch: [],
      sheets: read.sheets,
      blockers: [...blockers],
      notices,
      shop: {
        recognised: read.recognised,
        shop,
        gstinFound: shop?.gstin ?? found,
        months: monthTotals.map(([month, m]) => ({
          month, invoices: m.invoices, returns: m.returns, cancelled: m.cancelled, sales: text(m.sales), returned: text(m.returned), net: totalOf(m.sales).minus(totalOf(m.returned)).toFixed(2),
        })),
        tcs: tcs.toFixed(2),
      },
    },
  };
}
