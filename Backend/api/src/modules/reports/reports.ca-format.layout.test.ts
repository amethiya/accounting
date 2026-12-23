import { CA_FORMAT_HEADS, CA_FORMAT_TEXTS, caBalanceSheetResponse, type CaFormatHead, type CaFormatText } from '@books/shared';
import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';

import { layOut, ledgersWithMovementNotes, type CaLayoutInput } from './reports.ca-format.layout.js';
import { sixMonthsBefore } from './reports.ca-format.service.js';
import type { CaBooks, CaEntry, CaLedgerYear, CaMovement } from '../accounting/accounting.ca-format.service.js';

const d = (v: number): Decimal => new Decimal(v);
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let next = 0;
function ledger(name: string, groupKey: string | null, nature: 'asset' | 'liability', now: number, before: number): CaEntry {
  next += 1;
  return { kind: 'ledger', id: uuid(next), name, groupName: name, nature, groupKey, amounts: [d(now), d(before)] };
}
const computed = (kind: CaEntry['kind'], now: number, before: number): CaEntry => ({ kind, id: kind, name: '', groupName: '', nature: 'asset', groupKey: null, amounts: [d(now), d(before)] });

const asha = ledger('Asha capital', 'capital_account', 'liability', -700, -500);
const ravi = ledger('Ravi capital', 'capital_account', 'liability', -260, -200);
const van = ledger('Delivery van', 'fixed_assets', 'asset', 360, 400);
const customer = ledger('Mehta Stores', 'sundry_debtors', 'asset', 500, 300);
const advance = ledger('Kiran Traders', 'sundry_debtors', 'asset', -40, 20);
const supplier = ledger('Supplier', 'sundry_creditors', 'liability', -150, -120);
const overdrawn = ledger('City Bank', 'bank_accounts', 'asset', -60, 90);
const cash = ledger('Cash', 'cash_in_hand', 'asset', 230, 60);
const loan = ledger('Term loan', 'secured_loans', 'liability', -80, -150);
const stock = computed('stock', 200, 100);
const entries = [asha, ravi, van, customer, advance, supplier, overdrawn, cash, loan, stock, computed('profit_previous', 0, 0), computed('profit_current', 0, 0), computed('profit_transferred', 0, 0), computed('difference', 0, 0)];

const books = (over: Partial<CaBooks> = {}): CaBooks => ({
  financialYear: { startDate: '2025-04-01', endDate: '2026-03-31', label: '2025-26', token: '25-26' },
  columns: [
    { key: 'asOf', asOf: '2026-03-31', basis: 'books' },
    { key: 'previous', asOf: '2025-03-31', basis: 'books' },
  ],
  entries,
  entityType: 'partnership',
  meta: { key: 'balance_sheet', generatedAt: '2026-04-01T00:00:00.000Z', asOf: '2026-03-31', currency: 'INR', warnings: [] },
  ...over,
});
const texts = (saved: Partial<Record<CaFormatText['key'], string>> = {}): CaFormatText[] => CA_FORMAT_TEXTS.map((key) => ({ key, text: saved[key] ?? '', version: saved[key] ? 1 : null, carriedFrom: null }));
const contra = (name: string, nature: 'asset' | 'liability' | 'income' | 'expense', isNonCashExpense = false): CaMovement['contra'][number] => ({
  id: uuid(900), name, status: 'active', groupId: uuid(901), groupName: '', nature, openingBalance: '0', openingDrCr: 'dr', isNonCashExpense,
});
const move = (debit: number, credit: number, against: CaMovement['contra'], isYearEndTransfer = false): CaMovement => ({ debit: d(debit), credit: d(credit), contra: against, isYearEndTransfer });
const year = (opening: number, closing: number, movements: CaMovement[]): CaLedgerYear => ({ opening: d(opening), closing: d(closing), movements });

function build(over: Partial<CaLayoutInput> = {}) {
  const result = layOut({ books: books(), chosen: new Map(), texts: texts(), years: [new Map(), new Map()], overSixMonths: [null, null], ...over });
  return caBalanceSheetResponse.parse(result);
}
const line = (r: ReturnType<typeof build>, head: CaFormatHead) => r.lines.find((l) => l.head === head)?.amounts;
const note = (r: ReturnType<typeof build>, head: CaFormatHead) => r.notes.find((n) => n.head === head)!;
const codes = (r: ReturnType<typeof build>) => r.checks.map((c) => c.code);

describe('the statement', () => {
  it('puts every ledger under its line, both years, and ties', () => {
    const r = build();
    expect(line(r, 'owners_capital')).toEqual(['960.00', '700.00']);
    expect(line(r, 'property_plant_equipment')).toEqual(['360.00', '400.00']);
    expect(line(r, 'inventories')).toEqual(['200.00', '100.00']);
    expect(line(r, 'long_term_borrowings')).toEqual(['80.00', '150.00']);
    expect(r.balanced).toBe(true);
    expect(r.totals.liabilities).toEqual(r.totals.assets);
  });

  it('shows a customer advance and an overdrawn bank as liabilities, year by year', () => {
    const r = build();
    expect(line(r, 'trade_receivables')).toEqual(['500.00', '320.00']);
    expect(line(r, 'other_current_liabilities')).toEqual(['40.00', '0.00']);
    expect(line(r, 'short_term_borrowings')).toEqual(['60.00', '0.00']);
    expect(line(r, 'cash_bank')).toEqual(['230.00', '150.00']);
    expect(r.checks.find((c) => c.code === 'other_side')!.names).toEqual(['Kiran Traders', 'City Bank']);
  });

  it('follows the line a person chose, also across the two sides', () => {
    const r = build({ chosen: new Map<string, CaFormatHead>([[van.id, 'intangible_assets'], [supplier.id, 'other_current_assets']]) });
    expect(line(r, 'intangible_assets')).toEqual(['360.00', '400.00']);
    expect(line(r, 'other_current_assets')).toEqual(['-150.00', '-120.00']);
    expect(r.balanced).toBe(true);
    expect(r.checks.find((c) => c.code === 'negative_line')!.heads).toEqual(['other_current_assets']);
    expect(r.ledgers.find((l) => l.ledgerId === van.id)).toMatchObject({ head: 'intangible_assets', chosen: true });
  });

  it('keeps the layout order and numbers the notes without gaps', () => {
    const r = build({ texts: texts({ policies: 'Mercantile system.', other: 'None.' }) });
    const order = r.lines.map((l) => CA_FORMAT_HEADS.indexOf(l.head));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(r.notes.map((n) => n.no)).toEqual(r.notes.map((_, i) => i + 1));
    expect(r.notes[0]).toMatchObject({ head: null, textKey: 'policies' });
    expect(r.notes.at(-1)).toMatchObject({ head: null, textKey: 'other' });
    for (const l of r.lines) expect(r.notes[l.noteNo - 1]!.head).toBe(l.head);
  });

  it('ends every note on the amount of its line', () => {
    const r = build();
    for (const l of r.lines) expect(note(r, l.head).rows.at(-1)).toMatchObject({ kind: 'total', amounts: l.amounts });
  });
});

describe('the notes', () => {
  it("splits an owner's account into what happened in the year", () => {
    const years = [
      new Map([
        [asha.id, year(-500, -700, [move(0, 50, [contra('Bank', 'asset')]), move(0, 30, [contra('Interest on capital', 'expense')]), move(0, 60, [contra('Partners salary', 'expense')]), move(90, 0, [contra('Cash', 'asset')]), move(0, 150, [], true)])],
        [ravi.id, year(-200, -260, [move(0, 50, [], true), move(0, 10, [contra('Rent', 'expense')])])],
      ]),
      null,
    ];
    const r = build({ years });
    const rows = note(r, 'owners_capital').rows.slice(0, 8);
    expect(rows.map((x) => [x.name ?? x.labelKey, x.amounts[0]])).toEqual([
      ['Asha capital', null],
      ['opening', '500.00'],
      ['introduced', '50.00'],
      ['interest', '30.00'],
      ['remuneration', '60.00'],
      ['share', '150.00'],
      ['withdrawals', '-90.00'],
      ['closing', '700.00'],
    ]);
    expect(rows[5]!.percent).toBe('75.00');
    expect(rows[1]!.amounts[1]).toBeNull();
    expect(r.checks.find((c) => c.code === 'capital_unclear')!.names).toEqual(['Ravi capital']);
  });

  it('shows additions, disposals and depreciation of an asset', () => {
    const years = [new Map([[van.id, year(400, 360, [move(50, 0, [contra('Bank', 'asset')]), move(0, 20, [contra('Bank', 'asset')]), move(0, 70, [contra('Wear', 'expense', true)])])]]), null];
    const rows = note(build({ years }), 'property_plant_equipment').rows;
    expect(rows.map((x) => [x.name ?? x.labelKey, x.amounts[0]])).toEqual([
      ['Delivery van', null], ['opening', '400.00'], ['additions', '50.00'], ['deductions', '-20.00'], ['depreciation', '-70.00'], ['closing', '360.00'], ['total', '360.00'],
    ]);
  });

  it('separates money due for more than six months, and refuses a split that cannot be right', () => {
    expect(note(build({ overSixMonths: [d(120), d(0)] }), 'trade_receivables').rows.map((x) => x.amounts)).toEqual([['120.00', '0.00'], ['380.00', '320.00'], ['500.00', '320.00']]);
    const wrong = build({ overSixMonths: [d(501), null] });
    expect(note(wrong, 'trade_receivables').rows.map((x) => x.labelKey)).toEqual(['receivables', 'total']);
    expect(codes(wrong)).toContain('receivables_age_unknown');
  });

  it('groups cash and banks, and carries the written notes to their lines', () => {
    const r = build({ texts: texts({ borrowings: 'Secured on the van.', msme: 'Nothing overdue.' }) });
    expect(note(r, 'cash_bank').rows.map((x) => x.labelKey ?? x.name)).toEqual(['cash_in_hand', 'Cash', 'banks', 'City Bank', 'total']);
    expect(note(r, 'long_term_borrowings').textKey).toBe('borrowings');
    expect(note(r, 'trade_payables').textKey).toBe('msme');
    expect(note(r, 'short_term_borrowings').textKey).toBeNull();
    expect(codes(r)).not.toContain('msme_missing');
    expect(codes(r)).toContain('policies_missing');
  });

  it('asks for movements of owners and long-lived assets only, wherever a person put them', () => {
    expect(ledgersWithMovementNotes(entries, new Map())).toEqual([asha.id, ravi.id, van.id]);
    expect(ledgersWithMovementNotes(entries, new Map([[van.id, 'inventories' as const]]))).toEqual([asha.id, ravi.id]);
  });
});

describe('what a CA should check', () => {
  it('warns that companies and LLPs have another format', () => {
    expect(codes(build({ books: books({ entityType: 'private_limited' }) }))).toContain('entity_company');
    expect(codes(build({ books: books({ entityType: 'llp' }) }))).toContain('entity_llp');
    expect(codes(build({ books: books({ entityType: null }) }))).toContain('entity_missing');
    expect(codes(build()).filter((c) => c.startsWith('entity'))).toEqual([]);
  });

  it('points at profit nobody has taken over once the year is over', () => {
    const withProfit = entries.map((e) => (e.kind === 'profit_current' ? { ...e, amounts: [d(-75), d(0)] } : e.id === cash.id ? { ...e, amounts: [d(305), d(60)] } : e));
    const r = build({ books: books({ entries: withProfit }) });
    expect(line(r, 'reserves_surplus')).toEqual(['75.00', '0.00']);
    expect(codes(r)).toContain('profit_not_transferred');
    const early = build({ books: books({ entries: withProfit, columns: [{ key: 'asOf', asOf: '2025-12-31', basis: 'books' }, { key: 'previous', asOf: '2025-03-31', basis: 'books' }] }) });
    expect(codes(early)).toContain('year_not_over');
    expect(codes(early)).not.toContain('profit_not_transferred');
  });
});

describe('sixMonthsBefore', () => {
  it.each([
    ['2026-03-31', '2025-09-30'],
    ['2026-08-31', '2026-02-28'],
    ['2026-12-23', '2026-06-23'],
    ['2026-06-30', '2025-12-30'],
  ])('%s -> %s', (from, to) => expect(sixMonthsBefore(from)).toBe(to));
});
