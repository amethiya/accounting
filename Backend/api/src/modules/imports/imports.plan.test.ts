import { DEFAULT_BOOK_IMPORT_MAPPING, type BookImportMapping, type ImportIssueCode } from '@books/shared';
import { beforeAll, describe, expect, it } from 'vitest';

import { emptyBooks, type AccountPayload, type EntryPayload, type GroupPayload, type ItemPayload, type SourceBooks, type SourceEntry } from './imports.books.types.js';
import { buildPlan, type Plan, type PlanContext, type PlanRow } from './imports.plan.js';
import { readTallyFiles } from './imports.tally.js';

const fixture = (name: string): string => new URL(`../../../tests/fixtures/imports/${name}`, import.meta.url).pathname;

const G = (key: string, name: string, nature: 'asset' | 'liability' | 'income' | 'expense', parentId: string | null = null) => ({ id: key, name, parentId, nature, systemKey: key });
const context = (over: Partial<PlanContext> = {}): PlanContext => ({
  companyName: 'Sharma Traders',
  companyStateCode: '27',
  today: '2026-01-10',
  fyStartMonth: 4,
  booksStart: '2026-04-01',
  lockedThrough: null,
  closedYears: [],
  hasVouchers: false,
  groups: [
    G('capital_account', 'Capital Account', 'liability'), G('reserves_surplus', 'Reserves & Surplus', 'liability', 'capital_account'), G('current_assets', 'Current Assets', 'asset'),
    G('sundry_debtors', 'Sundry Debtors', 'asset', 'current_assets'), G('cash_in_hand', 'Cash-in-Hand', 'asset', 'current_assets'), G('bank_accounts', 'Bank Accounts', 'asset', 'current_assets'),
    G('stock_in_hand', 'Stock-in-Hand', 'asset', 'current_assets'), G('current_liabilities', 'Current Liabilities', 'liability'), G('sundry_creditors', 'Sundry Creditors', 'liability', 'current_liabilities'),
    G('duties_taxes', 'Duties & Taxes', 'liability', 'current_liabilities'), G('sales_accounts', 'Sales Accounts', 'income'), G('purchase_accounts', 'Purchase Accounts', 'expense'),
    G('indirect_expenses', 'Indirect Expenses', 'expense'), G('suspense', 'Suspense Account', 'liability'),
  ],
  ledgers: [{ id: 'cash', name: 'Cash', groupId: 'cash_in_hand', active: true, opening: '0.00' }],
  items: [],
  taxRates: [{ id: 'gst18', rate: '18.0000' }],
  inventoryEnabled: true,
  importedKeys: new Set(),
  usedNumbers: new Set(),
  ...over,
});
const map = (over: Partial<BookImportMapping> = {}): BookImportMapping => ({ ...DEFAULT_BOOK_IMPORT_MAPPING, ...over });
const row = (plan: Plan, kind: PlanRow['kind'], title: string): PlanRow => {
  const found = plan.rows.find((r) => r.kind === kind && r.title === title);
  if (!found) throw new Error(`no ${kind} row ${title}`);
  return found;
};
const codes = (r: PlanRow): ImportIssueCode[] => r.issues.map((i) => i.code);

const account = (name: string, group: string | null, opening = '0.00') => ({
  name, group, opening, gstin: null, state: null, pan: null, phone: null, email: null, address: [], city: null, pincode: null, creditDays: null, bank: null,
});
const entry = (over: Partial<SourceEntry> = {}): SourceEntry => ({
  sourceKey: null, typeName: 'Journal', type: 'journal', date: '2025-06-01', number: '1', reference: null, referenceDate: null, narration: null,
  lines: [{ account: 'Rent', amount: '100.00' }, { account: 'Cash', amount: '-100.00' }], stock: [], ...over,
});
const sheetBooks = (over: Partial<SourceBooks>): SourceBooks => ({ ...emptyBooks(), accounts: [account('Rent', 'Indirect Expenses')], ...over });

describe('a Tally year', () => {
  let tally: SourceBooks;
  let plan: Plan;
  beforeAll(async () => {
    tally = await readTallyFiles([fixture('tally-masters.xml'), fixture('tally-daybook.xml')]);
    plan = buildPlan(tally, map(), context());
  });

  it('needs no answers and balances its opening figures', () => {
    expect(plan.analysis.blockers).toEqual([]);
    expect(plan.analysis).toMatchObject({ openingDebit: '185000.00', openingCredit: '185000.00', openingStock: '20000.00', firstDate: '2025-04-05', openingDate: '2025-04-01' });
    expect(plan.analysis.notices.map((n) => n.code)).toEqual(['BOOKS_START_WILL_CHANGE', 'SKIPPED_CANCELLED', 'SKIPPED_NOT_ACCOUNTING']);
  });

  it("keeps the user's own groups and uses the app's for the standard ones", () => {
    const groups = plan.rows.filter((r) => r.kind === 'group' && r.action === 'create').map((r) => r.payload as GroupPayload);
    expect(groups).toEqual([
      { kind: 'group', name: 'Mumbai Customers', parent: { key: 'sundry_debtors' }, nature: 'asset' },
      { kind: 'group', name: 'Transport & Freight', parent: { key: 'indirect_expenses' }, nature: 'expense' },
    ]);
  });

  it('turns customers, suppliers and bank accounts into what they are', () => {
    expect(row(plan, 'account', 'Asha Stores').payload as AccountPayload).toMatchObject({
      group: { name: 'Mumbai Customers' }, opening: '40000.00', party: { partyType: 'customer', stateCode: '27', gstin: '27AAPFU0939F1ZV', pan: 'AAPFU0939F', creditDays: 30 },
    });
    expect((row(plan, 'account', 'Verma Suppliers').payload as AccountPayload).party).toMatchObject({ partyType: 'supplier', stateCode: '24' });
    expect((row(plan, 'account', 'HDFC Bank').payload as AccountPayload).bank).toMatchObject({ ifsc: 'HDFC0000123' });
    expect((row(plan, 'account', 'Profit & Loss A/c').payload as AccountPayload).group).toEqual({ key: 'reserves_surplus' });
    expect(row(plan, 'account', 'Cash')).toMatchObject({ action: 'match', targetId: 'cash' });
  });

  it('plans items with tax rate and opening stock, and gives every entry a number of its own', () => {
    expect(row(plan, 'item', 'Steel Bottle 1L').payload as ItemPayload).toMatchObject({ unit: 'NOS', hsn: '73239390', taxRateId: 'gst18', opening: { quantity: '100.0000', rate: '200.0000' } });
    expect((row(plan, 'entry', 'Counter Sales 1').payload as EntryPayload).number).toBe('IMP/SAL/25-26/1');
    expect(codes(row(plan, 'entry', 'Journal 1'))).toEqual(['ENTRY_UNBALANCED']);
    expect(plan.analysis.counts.entry).toEqual({ total: 6, create: 5, match: 0, errors: 1, warnings: 0 });
  });

  it('skips what an earlier import already brought in', () => {
    const again = buildPlan(tally, map(), context({ importedKeys: new Set(['d7f1-S1']) }));
    expect(row(again, 'entry', 'Counter Sales 1').action).toBe('skip');
    expect(again.analysis.notices).toContainEqual({ code: 'ALREADY_IMPORTED', params: { count: '1' } });
  });

  it('leaves opening balances out when the books already began on another day', () => {
    const later = buildPlan(tally, map(), context({ hasVouchers: true, booksStart: '2024-04-01' }));
    expect(later.analysis.notices).toContainEqual({ code: 'BOOKS_START_FIXED', params: { date: '2024-04-01', fileDate: '2025-04-01' } });
    expect((row(later, 'account', 'Asha Stores').payload as AccountPayload).opening).toBeNull();
    expect(later.analysis.openingStock).toBe('0.00');
  });

  it('leaves stock out when the company does not track it', () => {
    const plain = buildPlan(tally, map(), context({ inventoryEnabled: false }));
    expect((row(plain, 'entry', 'Counter Sales 1').payload as EntryPayload).stock).toEqual([]);
    expect(plain.analysis.notices.map((n) => n.code)).toContain('STOCK_SWITCHED_OFF');
  });
});

describe('what the person is asked', () => {
  it('asks where an unknown group belongs, then keeps it as a group there', () => {
    const books = sheetBooks({ accounts: [account('Rent', 'Shop Costs')] });
    const asked = buildPlan(books, map(), context());
    expect(asked.analysis.blockers).toEqual(['GROUPS_NEED_MATCHING']);
    expect(asked.analysis.groupsToMatch).toEqual([{ key: 'shop costs', name: 'Shop Costs', count: 1, chosen: null }]);
    const told = buildPlan(books, map({ groups: { 'shop costs': 'indirect_expenses' } }), context());
    expect(told.analysis.blockers).toEqual([]);
    expect(told.analysis.groupsToMatch[0]?.chosen).toBe('indirect_expenses');
    expect(row(told, 'group', 'Shop Costs').payload).toEqual({ kind: 'group', name: 'Shop Costs', parent: { key: 'indirect_expenses' }, nature: 'expense' });
    expect((row(told, 'account', 'Rent').payload as AccountPayload).group).toEqual({ name: 'Shop Costs' });
  });

  it('asks about an account only the entries mention, and about an unknown entry type', () => {
    const books = sheetBooks({ accounts: [], entries: [entry({ type: null, typeName: 'Khata Entry' })] });
    const asked = buildPlan(books, map(), context());
    expect(asked.analysis.blockers.sort()).toEqual(['ACCOUNTS_NEED_MATCHING', 'VOUCHER_TYPES_NEED_MATCHING']);
    expect(asked.analysis.accountsToMatch.map((a) => a.name)).toEqual(['Rent']);
    const told = buildPlan(books, map({ accounts: { rent: 'indirect_expenses' }, voucherTypes: { 'khata entry': 'journal' } }), context());
    expect(told.analysis.blockers).toEqual([]);
    expect(told.analysis.counts.entry.create).toBe(1);
  });
});

describe('entries with problems', () => {
  const one = (e: Partial<SourceEntry>, ctx: Partial<PlanContext> = {}): PlanRow => {
    const plan = buildPlan(sheetBooks({ entries: [entry(e)] }), map(), context({ booksStart: '2025-04-01', hasVouchers: true, ...ctx }));
    return plan.rows.find((r) => r.kind === 'entry')!;
  };
  it.each([
    ['DATE_INVALID', { date: null }, {}],
    ['ENTRY_BEFORE_BOOKS_START', { date: '2025-03-31' }, {}],
    ['ENTRY_TOO_FAR_AHEAD', { date: '2030-04-01' }, {}],
    ['ENTRY_PERIOD_LOCKED', { date: '2025-06-01' }, { lockedThrough: '2025-06-30' }],
    ['ENTRY_YEAR_CLOSED', { date: '2025-06-01' }, { closedYears: [{ startDate: '2025-04-01', endDate: '2026-03-31', label: '2025-26' }] }],
    ['ENTRY_TOO_FEW_LINES', { lines: [] }, {}],
    ['AMOUNT_INVALID', { lines: [{ account: 'Rent', amount: null }, { account: 'Cash', amount: '-1.00' }] }, {}],
  ] as const)('%s', (code, e, ctx) => {
    expect(codes(one(e as Partial<SourceEntry>, ctx as Partial<PlanContext>))).toContain(code);
  });

  it('brings a payment without cash or bank in as a journal', () => {
    const r = one({ type: 'payment', lines: [{ account: 'Rent', amount: '100.00' }, { account: 'Rent', amount: '-100.00' }] });
    expect(codes(r)).toEqual(['ENTRY_POSTED_AS_JOURNAL']);
    expect((r.payload as EntryPayload).type).toBe('journal');
  });

  it('keeps identical entries of one file apart, and numbers a repeated number again', () => {
    const plan = buildPlan(sheetBooks({ entries: [entry(), entry()] }), map(), context());
    const [a, b] = plan.rows.filter((r) => r.kind === 'entry');
    expect(b!.sourceKey).toBe(`${a!.sourceKey}#2`);
    expect((b!.payload as EntryPayload).number).toBe('IMP/JRN/25-26/1~2');
    expect(codes(b!)).toEqual(['ENTRY_NUMBER_REPEATED']);
  });
});

describe('accounts that clash', () => {
  it('makes a second account when the app has one of that name of another kind', () => {
    const plan = buildPlan(sheetBooks({ accounts: [account('Cash', 'Indirect Expenses')], entries: [entry({ lines: [{ account: 'Cash', amount: '5.00' }, { account: 'Cash', amount: '-5.00' }] })] }), map(), context());
    const made = row(plan, 'account', 'Cash (Indirect Expenses)');
    expect(made.action).toBe('create');
    expect((plan.rows.find((r) => r.kind === 'entry')!.payload as EntryPayload).lines[0]!.account).toBe('Cash (Indirect Expenses)');
  });

  it('refuses a second account of one name with another balance, and warns before replacing one', () => {
    const plan = buildPlan(
      sheetBooks({ accounts: [account('Cash', 'Cash-in-Hand', '50.00'), account('cash', 'Cash-in-Hand', '70.00')] }),
      map(),
      context({ ledgers: [{ id: 'cash', name: 'Cash', groupId: 'cash_in_hand', active: true, opening: '10.00' }] }),
    );
    const rows = plan.rows.filter((r) => r.kind === 'account');
    expect(rows.map(codes)).toEqual([['OPENING_REPLACED'], ['ACCOUNT_DUPLICATE']]);
  });

  it('counts stock once: from the items, not from the stock account as well', () => {
    const plan = buildPlan(
      sheetBooks({
        accounts: [account('Opening Stock', 'Stock-in-Hand', '500.00')],
        items: [{ name: 'Pen', unit: null, isService: false, hsn: null, gstRate: null, openingQty: '10', openingValue: '500.00', saleRate: null, purchaseRate: null }],
      }),
      map(),
      context(),
    );
    expect(plan.analysis.openingDebit).toBe('500.00');
    expect(plan.analysis.notices.map((n) => n.code)).toContain('STOCK_LEDGER_OPENING');
    expect(codes(row(plan, 'item', 'Pen'))).toEqual(['ITEM_HSN_MISSING']);
  });
});
