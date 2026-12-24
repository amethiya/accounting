import {
  CA_FORMAT_HEADS,
  CA_FORMAT_SECTIONS,
  caFormatSideOf,
  type CaBalanceSheetResponse,
  type CaFormatCheck,
  type CaFormatCheckCode,
  type CaFormatHead,
  type CaFormatNote,
  type CaFormatNoteRow,
  type CaFormatText,
  type CaFormatTextKey,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import type { CaBooks, CaEntry, CaLedgerYear, CaMovement } from '../accounting/accounting.ca-format.service.js';

/**
 * T-5801 - the books laid out the way ICAI advises for non-corporate entities. Pure: figures in, statement out. Nothing is
 * left out and nothing is added, so both sides always tie the way the ordinary balance sheet does.
 */
const ZERO = new Decimal(0);
const fmt = (v: Decimal): string => v.toFixed(2);
const sum = (values: Decimal[]): Decimal => values.reduce((total, v) => total.plus(v), ZERO);

/** Where the ledgers of each built-in group go, until a person moves one. */
const HEAD_OF_GROUP: Record<string, CaFormatHead> = {
  capital_account: 'owners_capital',
  reserves_surplus: 'reserves_surplus',
  loans_liability: 'long_term_borrowings',
  secured_loans: 'long_term_borrowings',
  unsecured_loans: 'long_term_borrowings',
  bank_od_cc: 'short_term_borrowings',
  current_liabilities: 'other_current_liabilities',
  duties_taxes: 'other_current_liabilities',
  provisions: 'short_term_provisions',
  sundry_creditors: 'trade_payables',
  fixed_assets: 'property_plant_equipment',
  investments: 'non_current_investments',
  current_assets: 'other_current_assets',
  stock_in_hand: 'inventories',
  sundry_debtors: 'trade_receivables',
  cash_in_hand: 'cash_bank',
  bank_accounts: 'cash_bank',
  loans_advances_asset: 'short_term_loans_advances',
  deposits_asset: 'other_non_current_assets',
  suspense: 'other_current_assets',
};

/** Where a balance goes when it falls on the other side: an advance from a customer is a liability, not a negative asset. */
const OTHER_SIDE: Partial<Record<CaFormatHead, CaFormatHead>> = {
  trade_receivables: 'other_current_liabilities',
  trade_payables: 'short_term_loans_advances',
  cash_bank: 'short_term_borrowings',
  short_term_borrowings: 'cash_bank',
  other_current_liabilities: 'other_current_assets',
  other_current_assets: 'other_current_liabilities',
  short_term_loans_advances: 'other_current_liabilities',
};

/** Lines whose note shows how each ledger moved in the year. */
const OWNER_HEADS: readonly CaFormatHead[] = ['owners_capital', 'owners_current'];
const ASSET_HEADS: readonly CaFormatHead[] = ['property_plant_equipment', 'intangible_assets', 'capital_work_in_progress', 'intangibles_under_development'];

const onSide = (head: CaFormatHead, debitPositive: Decimal): Decimal => (caFormatSideOf(head) === 'asset' ? debitPositive : debitPositive.negated());

function defaultHead(entry: CaEntry): CaFormatHead {
  if (entry.kind === 'stock') return 'inventories';
  if (entry.kind === 'difference') return 'other_current_assets';
  if (entry.kind !== 'ledger') return 'reserves_surplus';
  return HEAD_OF_GROUP[entry.groupKey ?? ''] ?? (entry.nature === 'asset' ? 'other_current_assets' : 'other_current_liabilities');
}

function headFor(entry: CaEntry, amount: Decimal, chosen: ReadonlyMap<string, CaFormatHead>): CaFormatHead {
  const choice = chosen.get(entry.id);
  if (choice) return choice;
  const head = defaultHead(entry);
  return onSide(head, amount).isNegative() ? (OTHER_SIDE[head] ?? head) : head;
}

/** The ledgers whose movements the notes need. */
export function ledgersWithMovementNotes(entries: CaEntry[], chosen: ReadonlyMap<string, CaFormatHead>): string[] {
  return entries.filter((e) => e.kind === 'ledger' && [...OWNER_HEADS, ...ASSET_HEADS].includes(chosen.get(e.id) ?? defaultHead(e))).map((e) => e.id);
}

// ------------------------------------------------- how a ledger moved

const INTEREST = /interest|ब्याज/i;
const REMUNERATION = /remuneration|salary|commission|bonus|पारिश्रमिक|वेतन|कमीशन/i;
const DEPRECIATION = /depreciat|amorti[sz]|मूल्यह्रास/i;

type Part = 'introduced' | 'interest' | 'remuneration' | 'withdrawals' | 'share' | 'additions' | 'deductions' | 'depreciation';

function ownerPart(m: CaMovement): { part: Part; unclear: boolean } {
  if (m.isYearEndTransfer) return { part: 'share', unclear: false };
  const throughProfit = m.contra.filter((c) => c.nature === 'income' || c.nature === 'expense');
  if (m.debit.greaterThan(0)) return { part: 'withdrawals', unclear: throughProfit.length > 0 };
  if (m.contra.length > 0 && m.contra.every((c) => c.nature === 'expense' && INTEREST.test(c.name))) return { part: 'interest', unclear: false };
  if (m.contra.length > 0 && m.contra.every((c) => c.nature === 'expense' && REMUNERATION.test(c.name))) return { part: 'remuneration', unclear: false };
  return { part: 'introduced', unclear: throughProfit.length > 0 };
}

function assetPart(m: CaMovement): { part: Part; unclear: boolean } {
  if (m.debit.greaterThan(0)) return { part: 'additions', unclear: false };
  return { part: m.contra.some((c) => c.nature === 'expense' && (c.isNonCashExpense || DEPRECIATION.test(c.name))) ? 'depreciation' : 'deductions', unclear: false };
}

const OWNER_PARTS: Part[] = ['introduced', 'interest', 'remuneration', 'share', 'withdrawals'];
const ASSET_PARTS: Part[] = ['additions', 'deductions', 'depreciation'];

interface YearParts {
  opening: Decimal;
  parts: Map<Part, Decimal>;
  unclear: boolean;
}

function partsOf(year: CaLedgerYear, owner: boolean, head: CaFormatHead): YearParts {
  const parts = new Map<Part, Decimal>();
  let unclear = false;
  for (const m of year.movements) {
    const c = owner ? ownerPart(m) : assetPart(m);
    unclear ||= c.unclear;
    parts.set(c.part, (parts.get(c.part) ?? ZERO).plus(onSide(head, m.debit.minus(m.credit))));
  }
  return { opening: onSide(head, year.opening), parts, unclear };
}

// ------------------------------------------------- the statement

export interface CaLayoutInput {
  books: CaBooks;
  chosen: ReadonlyMap<string, CaFormatHead>;
  texts: CaFormatText[];
  /** Movements for each column; null for a column taken from opening balances. */
  years: (Map<string, CaLedgerYear> | null)[];
  /** Receivables due for more than six months, for each column; null when not known. */
  overSixMonths: (Decimal | null)[];
}

type Placed = { entry: CaEntry; amounts: Decimal[] };

export function layOut(input: CaLayoutInput): CaBalanceSheetResponse {
  const { books, chosen } = input;
  const n = books.columns.length;
  const cols = [...Array(n).keys()];

  const placed = new Map<CaFormatHead, Placed[]>(CA_FORMAT_HEADS.map((h) => [h, []]));
  const switched = new Set<string>();
  for (const entry of books.entries) {
    const heads = entry.amounts.map((a) => headFor(entry, a, chosen));
    if (entry.kind === 'ledger' && !chosen.has(entry.id) && !entry.amounts[0]!.isZero() && heads[0] !== defaultHead(entry)) switched.add(entry.name);
    for (const head of new Set(heads)) {
      placed.get(head)!.push({ entry, amounts: entry.amounts.map((a, i) => (heads[i] === head ? onSide(head, a) : ZERO)) });
    }
  }
  const totalsOf = (rows: Placed[]): Decimal[] => cols.map((i) => sum(rows.map((r) => r.amounts[i]!)));
  const headTotals = new Map(CA_FORMAT_HEADS.map((h) => [h, totalsOf(placed.get(h)!)]));

  // ---- notes
  const row = (r: Partial<Omit<CaFormatNoteRow, 'amounts'>> & { amounts: (Decimal | null)[] }): CaFormatNoteRow => ({
    kind: r.kind ?? 'row',
    depth: r.depth ?? 0,
    name: r.name ?? null,
    labelKey: r.labelKey ?? null,
    percent: r.percent ?? null,
    amounts: r.amounts.map((a) => (a === null ? null : fmt(a))),
  });
  const heading = (label: { name?: string; labelKey?: string }): CaFormatNoteRow => ({ ...row({ kind: 'heading', ...label, amounts: [] }), amounts: cols.map(() => null) });
  const nothing = (amounts: (Decimal | null)[]): boolean => amounts.every((a) => a === null || a.isZero());

  const unclear = new Set<string>();
  const movementRows = (head: CaFormatHead, owner: boolean): CaFormatNoteRow[] => {
    const rows = placed.get(head)!;
    const byLedger = rows.map((p) => ({ p, years: input.years.map((y) => { const year = y?.get(p.entry.id); return year ? partsOf(year, owner, head) : null; }) }));
    const shares = cols.map((i) => sum(byLedger.map((l) => l.years[i]?.parts.get('share') ?? ZERO)));
    return byLedger.flatMap(({ p, years }) => {
      if (years.some((y) => y?.unclear)) unclear.add(p.entry.name);
      const parts = (owner ? OWNER_PARTS : ASSET_PARTS).map((part) => ({ part, amounts: years.map((y) => (y ? (y.parts.get(part) ?? ZERO) : null)) }));
      const opening = years.map((y) => (y ? y.opening : null));
      if (nothing(p.amounts) && nothing(opening) && parts.every((x) => nothing(x.amounts))) return [];
      const shareColumn = cols.find((i) => years[i]?.parts.get('share') !== undefined && !shares[i]!.isZero());
      return [
        heading({ name: p.entry.name }),
        ...(nothing(opening) ? [] : [row({ depth: 1, labelKey: 'opening', amounts: opening })]),
        ...parts
          .filter((x) => !nothing(x.amounts))
          .map((x) =>
            row({
              depth: 1,
              labelKey: x.part,
              amounts: x.amounts,
              ...(x.part === 'share' && shareColumn !== undefined ? { percent: years[shareColumn]!.parts.get('share')!.div(shares[shareColumn]!).times(100).toFixed(2) } : {}),
            }),
          ),
        row({ depth: 1, labelKey: 'closing', amounts: p.amounts }),
      ];
    });
  };

  const COMPUTED: Record<Exclude<CaEntry['kind'], 'ledger'>, string> = {
    stock: 'closing_stock',
    profit_previous: 'profit_previous',
    profit_current: 'profit_current',
    profit_transferred: 'profit_transferred',
    difference: 'opening_difference',
  };
  const plainRow = (p: Placed, depth: number): CaFormatNoteRow =>
    row({ depth, ...(p.entry.kind === 'ledger' ? { name: p.entry.name } : { labelKey: COMPUTED[p.entry.kind] }), amounts: p.amounts });
  /** Loans split into secured and unsecured, money into cash and banks, the way the guidance asks. */
  const partHeading = (head: CaFormatHead, e: CaEntry): string => {
    if (head === 'cash_bank') return e.groupKey === 'cash_in_hand' ? 'cash_in_hand' : e.groupKey === 'bank_accounts' || e.groupKey === 'bank_od_cc' ? 'banks' : 'others';
    if (head === 'long_term_borrowings') return e.groupKey === 'secured_loans' ? 'secured' : e.groupKey === 'unsecured_loans' ? 'unsecured' : 'others';
    return '';
  };
  const plainRows = (head: CaFormatHead): CaFormatNoteRow[] => {
    const rows = placed.get(head)!.filter((p) => !nothing(p.amounts));
    const headings = new Set(rows.map((p) => partHeading(head, p.entry)));
    if (headings.has('')) return rows.map((p) => plainRow(p, 0));
    return ['cash_in_hand', 'banks', 'secured', 'unsecured', 'others']
      .filter((k) => headings.has(k))
      .flatMap((k) => [heading({ labelKey: k }), ...rows.filter((p) => partHeading(head, p.entry) === k).map((p) => plainRow(p, 1))]);
  };

  // More old bills than the whole balance means money received has not been set against bills: the split would mislead.
  const receivables = headTotals.get('trade_receivables')!;
  const old = cols.map((i) => { const v = input.overSixMonths[i] ?? null; return v !== null && v.lessThanOrEqualTo(receivables[i]!) ? v : null; });
  const rowsOf = (head: CaFormatHead): CaFormatNoteRow[] => {
    if (OWNER_HEADS.includes(head)) return movementRows(head, true);
    if (ASSET_HEADS.includes(head)) return movementRows(head, false);
    if (nothing(headTotals.get(head)!)) return plainRows(head);
    if (head === 'trade_payables') return [row({ labelKey: 'payables', amounts: headTotals.get(head)! })];
    if (head === 'trade_receivables') {
      return nothing(old) && old.some((v) => v === null)
        ? [row({ labelKey: 'receivables', amounts: receivables })]
        : [
            row({ labelKey: 'receivables_over_six_months', amounts: old }),
            row({ labelKey: 'receivables_other', amounts: cols.map((i) => (old[i] === null ? null : receivables[i]!.minus(old[i]!))) }),
          ];
    }
    return plainRows(head);
  };

  const textOf = new Map(input.texts.filter((t) => t.text !== '').map((t) => [t.key, t.text]));
  const notes: CaFormatNote[] = [];
  const add = (head: CaFormatHead | null, textKey: CaFormatTextKey | null, rows: CaFormatNoteRow[]): number => {
    if (textKey) textOf.delete(textKey);
    notes.push({ no: notes.length + 1, head, textKey, rows });
    return notes.length;
  };
  const written = (key: CaFormatTextKey): CaFormatTextKey | null => (textOf.has(key) ? key : null);
  if (written('policies')) add(null, 'policies', []);
  const lines: CaBalanceSheetResponse['lines'] = [];
  for (const head of CA_FORMAT_HEADS) {
    const rows = rowsOf(head);
    if (rows.length === 0) continue;
    const total = headTotals.get(head)!;
    const textKey = head === 'long_term_borrowings' || head === 'short_term_borrowings' ? written('borrowings') : head === 'trade_payables' ? written('msme') : null;
    const noteNo = add(head, textKey, [...rows, row({ kind: 'total', labelKey: 'total', amounts: total })]);
    lines.push({ head, noteNo, amounts: total.map(fmt) });
  }
  for (const key of ['borrowings', 'msme', 'contingent', 'other'] as const) if (written(key)) add(null, key, []);

  // ---- totals
  const sectionTotals = Object.fromEntries(CA_FORMAT_SECTIONS.map((s) => [s.key, cols.map((i) => sum(s.heads.map((h) => headTotals.get(h)![i]!)))]));
  const sideTotal = (side: 'asset' | 'liability'): Decimal[] => cols.map((i) => sum(CA_FORMAT_SECTIONS.filter((s) => s.side === side).map((s) => sectionTotals[s.key]![i]!)));
  const liabilities = sideTotal('liability');
  const assets = sideTotal('asset');

  // ---- what a CA should look at
  const checks: CaFormatCheck[] = [];
  const check = (code: CaFormatCheckCode, when: boolean, about: { names?: Iterable<string>; heads?: CaFormatHead[] } = {}): void => {
    const names = [...(about.names ?? [])];
    if (when) checks.push({ code, names: names.slice(0, 5), heads: about.heads ?? [], count: names.length });
  };
  const now = (kinds: CaEntry['kind'][]): Decimal => sum(books.entries.filter((e) => kinds.includes(e.kind)).map((e) => e.amounts[0]!));
  const isCompany = books.entityType === 'private_limited' || books.entityType === 'public_limited';
  const yearOver = books.columns[0]!.asOf === books.financialYear.endDate;
  const suspense = books.entries.filter((e) => e.groupKey === 'suspense' && !e.amounts[0]!.isZero()).map((e) => e.name);
  const negative = lines.filter((l) => l.head !== 'reserves_surplus' && l.amounts.some((a) => new Decimal(a).isNegative())).map((l) => l.head);
  const has = (key: CaFormatTextKey): boolean => input.texts.some((t) => t.key === key && t.text !== '');
  const shown = (head: CaFormatHead): boolean => lines.some((l) => l.head === head);
  check('entity_company', isCompany);
  check('entity_llp', books.entityType === 'llp');
  check('entity_missing', books.entityType === null);
  check('year_not_over', !yearOver);
  check('previous_from_openings', books.columns[1]?.basis === 'opening');
  check('opening_difference', books.entries.some((e) => e.kind === 'difference' && !nothing(e.amounts)));
  check('suspense', suspense.length > 0, { names: suspense });
  check('profit_not_transferred', yearOver && !isCompany && !now(['profit_previous', 'profit_current', 'profit_transferred']).isZero());
  check('capital_unclear', unclear.size > 0, { names: unclear });
  check('negative_line', negative.length > 0, { heads: negative });
  check('other_side', switched.size > 0, { names: switched });
  check('receivables_age_unknown', old[0] === null && receivables[0]!.greaterThan(0));
  check('policies_missing', !has('policies'));
  check('borrowings_missing', !has('borrowings') && (shown('long_term_borrowings') || shown('short_term_borrowings')));
  check('msme_missing', !has('msme') && shown('trade_payables'));
  check('contingent_missing', !has('contingent'));

  return {
    meta: { ...books.meta, key: 'balance_sheet_ca' },
    financialYear: { label: books.financialYear.label, startDate: books.financialYear.startDate, endDate: books.financialYear.endDate },
    columns: books.columns,
    lines,
    sectionTotals: Object.fromEntries(Object.entries(sectionTotals).map(([k, v]) => [k, v.map(fmt)])),
    totals: { liabilities: liabilities.map(fmt), assets: assets.map(fmt) },
    balanced: liabilities.every((v, i) => v.equals(assets[i]!)),
    notes,
    texts: input.texts,
    ledgers: books.entries
      .filter((e) => e.kind === 'ledger' && (chosen.has(e.id) || !nothing(e.amounts)))
      .map((e) => {
        const head = headFor(e, e.amounts[0]!, chosen);
        return { ledgerId: e.id, name: e.name, groupName: e.groupName, nature: e.nature, head, chosen: chosen.has(e.id), amounts: e.amounts.map((a) => fmt(onSide(head, a))) };
      }),
    checks,
  };
}
