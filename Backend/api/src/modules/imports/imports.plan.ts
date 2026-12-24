import {
  BOOK_IMPORT_MAX_VOUCHERS,
  gstinShape,
  isSacCode,
  ifscShape,
  PARTY_STATES,
  panShape,
  partyDetailProblems,
  VOUCHER_MAX_LINES,
  VOUCHER_MIN_LINES,
  type BookImportAnalysis,
  type BookImportMapping,
  type BookImportSheetView,
  type ImportBlocker,
  type ImportGroupKey,
  type ImportIssue,
  type ImportIssueCode,
  type ImportKindCounts,
  type ImportNotice,
  type ImportRowKind,
  type ImportVoucherType,
  type LedgerNature,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import type { AccountPayload, EntryPayload, GroupRef, RowPayload, SourceAccount, SourceBooks, SourceEntry, SourceItem } from './imports.books.types.js';
import { extraPrimaryNature, squash, standardGroupOf } from './imports.standard.js';
import { financialYearOf, isValidIsoDate, maxVoucherDate } from '../accounting/accounting.rules.js';

/**
 * M15: decides, without touching the database, what an import would do: which groups, accounts and items are new, which
 * already exist, and what is wrong with each entry. The preview shows this plan and the confirm step carries it out.
 */
export interface PlanContext {
  companyName: string;
  companyStateCode: string | null;
  today: string;
  fyStartMonth: number;
  booksStart: string;
  lockedThrough: string | null;
  closedYears: Array<{ startDate: string; endDate: string; label: string }>;
  /** Any posted or voided voucher: the books start date can no longer change. */
  hasVouchers: boolean;
  groups: Array<{ id: string; name: string; parentId: string | null; nature: LedgerNature; systemKey: string | null }>;
  ledgers: Array<{ id: string; name: string; groupId: string; active: boolean; opening: string }>;
  items: Array<{ id: string; name: string; isService: boolean; active: boolean; openingStock: string }>;
  taxRates: Array<{ id: string; rate: string }>;
  inventoryEnabled: boolean;
  /** Source keys of entries an earlier import posted and that are still in the books. */
  importedKeys: Set<string>;
  usedNumbers: Set<string>;
}

export interface PlanRow {
  kind: ImportRowKind;
  title: string;
  detail: string;
  date: string | null;
  amount: string | null;
  side: 'dr' | 'cr' | null;
  action: 'create' | 'match' | 'skip';
  issues: ImportIssue[];
  payload: RowPayload;
  sourceKey: string | null;
  targetId: string | null;
}
export interface Plan {
  rows: PlanRow[];
  analysis: BookImportAnalysis;
}

interface Placed {
  ref: GroupRef;
  name: string;
  nature: LedgerNature;
  party: 'customer' | 'supplier' | null;
  bank: boolean;
  cashOrBank: boolean;
  stock: boolean;
}
interface PlacedAccount {
  /** The account's name in the app: differs from the file's when the app has one of that name elsewhere. */
  name: string;
  cashOrBank: boolean;
  problem: boolean;
}

const lower = (s: string): string => s.trim().toLowerCase();
const ZERO = new Decimal(0);
const TYPE_SHORT: Record<ImportVoucherType, string> = { journal: 'JRN', payment: 'PMT', receipt: 'RCT', contra: 'CTR', sales: 'SAL', purchase: 'PUR', debit_note: 'DBN', credit_note: 'CRN' };

export const issue = (code: ImportIssueCode, severity: 'error' | 'warning', params?: Record<string, string>): ImportIssue => ({ code, severity, ...(params ? { params } : {}) });
export const hasError = (issues: ImportIssue[]): boolean => issues.some((i) => i.severity === 'error');
export const cut = (s: string | null, max: number): string | null => (s === null ? null : s.length > max ? `${s.slice(0, max - 1)}…` : s);

const STATES = new Map(PARTY_STATES.flatMap((s) => [[squash(s.name), s.code] as const]));
for (const [name, code] of [
  ['Orissa', '21'], ['Uttaranchal', '05'], ['Pondicherry', '34'], ['Chattisgarh', '22'], ['New Delhi', '07'], ['NCT of Delhi', '07'], ['Jammu & Kashmir', '01'],
  ['Andaman & Nicobar Islands', '35'], ['Dadra & Nagar Haveli', '26'], ['Daman & Diu', '26'], ['Dadra & Nagar Haveli and Daman & Diu', '26'], ['Tamilnadu', '33'],
] as const) STATES.set(squash(name), code);
const STATE_CODES = new Set(PARTY_STATES.map((s) => s.code));

export function stateCodeOf(raw: string | null): string | null {
  if (!raw) return null;
  const digits = /^\s*(\d{1,2})\b/.exec(raw)?.[1]?.padStart(2, '0');
  if (digits && STATE_CODES.has(digits)) return digits;
  return STATES.get(squash(raw.replace(/\(.*\)$/, ''))) ?? null;
}

export type DateRules = Pick<PlanContext, 'today' | 'fyStartMonth' | 'booksStart' | 'lockedThrough' | 'closedYears'>;

/** Why nothing can be entered on this day, or null. */
export function dateIssue(date: string | null, rules: DateRules): ImportIssue | null {
  if (!date) return issue('DATE_INVALID', 'error');
  if (date < rules.booksStart) return issue('ENTRY_BEFORE_BOOKS_START', 'error', { date: rules.booksStart });
  const latest = maxVoucherDate(rules.today, rules.fyStartMonth);
  if (date > latest) return issue('ENTRY_TOO_FAR_AHEAD', 'error', { date: latest });
  if (rules.lockedThrough !== null && date <= rules.lockedThrough) return issue('ENTRY_PERIOD_LOCKED', 'error', { date: rules.lockedThrough });
  const closed = rules.closedYears.find((y) => date >= y.startDate && date <= y.endDate);
  return closed ? issue('ENTRY_YEAR_CLOSED', 'error', { year: closed.label }) : null;
}

export function countRows(list: PlanRow[]): ImportKindCounts {
  return {
    total: list.length,
    create: list.filter((r) => r.action === 'create' && !hasError(r.issues)).length,
    match: list.filter((r) => r.action === 'match').length,
    errors: list.filter((r) => hasError(r.issues)).length,
    warnings: list.filter((r) => !hasError(r.issues) && r.issues.length > 0).length,
  };
}

export function buildPlan(books: SourceBooks, mapping: BookImportMapping, ctx: PlanContext, sheets: BookImportSheetView[] = []): Plan {
  const rows: PlanRow[] = [];
  const blockers = new Set<ImportBlocker>();
  const notices: ImportNotice[] = [];
  const notice = (code: ImportNotice['code'], params?: Record<string, string>): void => void notices.push({ code, ...(params ? { params } : {}) });

  if (sheets.some((s) => s.kind !== 'skip' && s.missing.length > 0) || (sheets.length > 0 && sheets.every((s) => s.kind === 'skip'))) blockers.add('SHEETS_NEED_MATCHING');

  const sourceEntries = mapping.includeEntries ? books.entries : [];

  // ---------------------------------------------------------------- dates
  const dates = sourceEntries.map((e) => e.date).filter((d): d is string => d !== null).sort();
  const firstDate = dates[0] ?? null;
  const naturalStart = firstDate ? financialYearOf(firstDate, ctx.fyStartMonth).startDate : ctx.booksStart;
  const wantedStart = mapping.openingDate ?? naturalStart;
  let booksStart = ctx.booksStart;
  let useOpenings = mapping.includeOpenings;
  if (!isValidIsoDate(wantedStart) || wantedStart > maxVoucherDate(ctx.today, ctx.fyStartMonth)) blockers.add('OPENING_DATE_INVALID');
  else if (wantedStart !== ctx.booksStart) {
    if (ctx.hasVouchers) {
      // The balances belong to another day than the one these books began on: adding them would count money twice.
      if (useOpenings) notice('BOOKS_START_FIXED', { date: ctx.booksStart, fileDate: wantedStart });
      useOpenings = false;
    } else {
      booksStart = wantedStart;
      notice('BOOKS_START_WILL_CHANGE', { from: ctx.booksStart, to: wantedStart });
    }
  }

  // ---------------------------------------------------------------- groups
  const appGroups = new Map(ctx.groups.map((g) => [g.id, g]));
  const appGroupByName = new Map(ctx.groups.map((g) => [lower(g.name), g]));
  const placeAppGroup = (g: PlanContext['groups'][number]): Placed => {
    const keys = new Set<string>();
    for (let at: typeof g | undefined = g, hop = 0; at && hop < 60; at = at.parentId ? appGroups.get(at.parentId) : undefined, hop += 1) if (at.systemKey) keys.add(at.systemKey);
    const bank = keys.has('bank_accounts') || keys.has('bank_od_cc');
    return {
      ref: g.systemKey ? { key: g.systemKey as ImportGroupKey } : { name: g.name },
      name: g.name,
      nature: g.nature,
      party: keys.has('sundry_debtors') ? 'customer' : keys.has('sundry_creditors') ? 'supplier' : null,
      bank,
      cashOrBank: bank || keys.has('cash_in_hand'),
      stock: keys.has('stock_in_hand'),
    };
  };
  const byKey = (key: ImportGroupKey): Placed | null => {
    const g = ctx.groups.find((x) => x.systemKey === key);
    return g ? placeAppGroup(g) : null;
  };

  const sourceGroups = new Map(books.groups.map((g) => [lower(g.name), g]));
  const marksStandard = books.groups.some((g) => g.standardName !== null);
  const placedGroups = new Map<string, Placed | null>();
  const unknownGroups = new Map<string, { name: string; count: number }>();
  const newGroups: PlanRow[] = [];

  function placeGroup(name: string, trail: Set<string> = new Set()): Placed | null {
    const id = lower(name);
    const done = placedGroups.get(id);
    if (done !== undefined) return done;
    if (trail.has(id)) return null;
    trail.add(id);
    const source = sourceGroups.get(id);
    let placed: Placed | null = null;
    let created = false;
    const chosen = mapping.groups[id];
    // Tally marks its own groups; one the user made under another group is theirs even if it is called `Suppliers`.
    const own = marksStandard && source !== undefined && source.standardName === null && source.parent !== null;
    const key = own ? null : standardGroupOf(source?.standardName ?? name);
    const existing = appGroupByName.get(id);
    if (key) placed = byKey(key);
    const parent = placed ? null : chosen ? byKey(chosen) : source?.parent ? placeGroup(source.parent, trail) : null;
    if (!placed && existing && (!parent || parent.nature === existing.nature)) placed = placeAppGroup(existing);
    if (!placed && !existing && parent) {
      const own = source?.name ?? name;
      placed = { ...parent, ref: { name: own }, name: own };
      created = true;
    }
    if (!placed && !existing && source && !source.parent) {
      const nature = source.nature ?? extraPrimaryNature(name);
      if (nature) {
        placed = { ref: { name: source.name }, name: source.name, nature, party: null, bank: false, cashOrBank: false, stock: false };
        created = true;
      }
    }
    // A child of an unknown group waits for that group; only the group that cannot be placed itself is asked about.
    if (!placed && !(source?.parent && !parent && !existing)) unknownGroups.set(id, { name, count: 0 });
    placedGroups.set(id, placed);
    if (source || !placed || created) {
      newGroups.push({
        kind: 'group',
        title: source?.name ?? name,
        detail: placed ? (created ? (parent?.name ?? '') : placed.name) : (source?.parent ?? ''),
        date: null,
        amount: null,
        side: null,
        action: created ? 'create' : placed ? 'match' : 'skip',
        issues: placed ? [] : [issue('GROUP_UNKNOWN', 'error', { group: name })],
        payload: { kind: 'group', name: source?.name ?? name, parent: created ? (parent?.ref ?? null) : null, nature: placed?.nature ?? 'asset' },
        sourceKey: id,
        targetId: !created && placed ? (('key' in placed.ref ? ctx.groups.find((g) => g.systemKey === (placed!.ref as { key: string }).key) : appGroupByName.get(lower(placed.name)))?.id ?? null) : null,
      });
    }
    return placed;
  }
  for (const g of books.groups) placeGroup(g.name);

  // ---------------------------------------------------------------- items
  const itemRows: PlanRow[] = [];
  const stockItems = new Map<string, string>();
  const appItems = new Map(ctx.items.map((i) => [lower(i.name), i]));
  let openingStock = ZERO;
  if (mapping.includeItems) {
    for (const i of ctx.items) if (!i.isService && i.active) stockItems.set(lower(i.name), i.name);
    const seen = new Set<string>();
    for (const item of books.items) {
      const id = lower(item.name);
      if (id === '' || seen.has(id)) continue;
      seen.add(id);
      const row = planItem(item);
      const p = row.payload as Extract<RowPayload, { kind: 'item' }>;
      if (p.itemType === 'goods' && !(row.action === 'match' && !stockItems.has(id))) stockItems.set(id, item.name);
      if (p.opening) openingStock = openingStock.plus(new Decimal(p.opening.quantity).times(p.opening.rate).toDecimalPlaces(2));
      itemRows.push(row);
    }
  }

  function planItem(item: SourceItem): PlanRow {
    const issues: ImportIssue[] = [];
    const existing = appItems.get(lower(item.name));
    const isService = existing ? existing.isService : item.isService;
    const digits = item.hsn?.replace(/\D/g, '') ?? '';
    const hsn = (isService ? isSacCode(digits) : /^\d{4,8}$/.test(digits)) ? digits : null;
    let taxRateId: string | null = null;
    if (!existing) {
      if (!isService && !hsn) issues.push(issue('ITEM_HSN_MISSING', 'warning'));
      if (item.gstRate !== null) {
        // 0% can mean nil-rated, exempt or outside GST: the person has to say which.
        if (!new Decimal(item.gstRate).isZero()) taxRateId = ctx.taxRates.find((r) => new Decimal(r.rate).equals(item.gstRate!))?.id ?? null;
        if (!taxRateId) issues.push(issue('ITEM_TAX_RATE_UNKNOWN', 'warning', { rate: item.gstRate }));
      }
    }
    let opening: { quantity: string; rate: string } | null = null;
    if (useOpenings && !isService) {
      if (item.openingQty === 'unreadable') issues.push(issue('STOCK_NOT_READ', 'warning', { item: item.name }));
      else {
        const quantity = new Decimal(item.openingQty);
        if (quantity.isNegative() && !quantity.isZero()) issues.push(issue('ITEM_OPENING_NEGATIVE', 'warning', { quantity: item.openingQty }));
        else if (!quantity.isZero()) {
          const rate = new Decimal(item.openingValue).div(quantity).toDecimalPlaces(4);
          opening = { quantity: quantity.toFixed(4), rate: rate.isNegative() ? '0' : rate.toFixed(4) };
          if (existing && !new Decimal(existing.openingStock).isZero() && !quantity.equals(existing.openingStock)) {
            issues.push(issue('OPENING_REPLACED', 'warning', { from: new Decimal(existing.openingStock).toFixed(), to: quantity.toFixed() }));
          }
        }
      }
    }
    const price = (p: string | null): string => (p === null ? '0' : new Decimal(p).toDecimalPlaces(4).toFixed());
    return {
      kind: 'item',
      title: item.name,
      detail: opening ? `${new Decimal(opening.quantity).toFixed()} ${item.unit ?? ''}`.trim() : (item.unit ?? ''),
      date: null,
      amount: opening ? new Decimal(item.openingValue).toFixed(2) : null,
      side: null,
      action: existing ? 'match' : 'create',
      issues,
      payload: {
        kind: 'item',
        name: item.name,
        itemType: isService ? 'service' : 'goods',
        unit: (item.unit ?? 'NOS').trim().toUpperCase().slice(0, 12) || 'NOS',
        hsn,
        taxRateId,
        saleRate: price(item.saleRate),
        purchaseRate: price(item.purchaseRate),
        opening,
      },
      sourceKey: lower(item.name),
      targetId: existing?.id ?? null,
    };
  }

  // ---------------------------------------------------------------- accounts
  const accountRows: PlanRow[] = [];
  const accounts = new Map<string, PlacedAccount>();
  const accountOpenings = new Map<string, string | null>();
  const unmatchedAccounts = new Map<string, { name: string; count: number }>();
  const appLedgers = new Map(ctx.ledgers.map((l) => [lower(l.name), l]));
  const takenNames = new Set([...appLedgers.keys(), ...books.accounts.map((a) => lower(a.name))]);
  let openingDebit = ZERO;
  let openingCredit = ZERO;
  let stockLedgerDropped = false;

  function planAccount(a: SourceAccount, forced: ImportGroupKey | null): void {
    const id = lower(a.name);
    const issues: ImportIssue[] = [];
    const seenOpening = accountOpenings.get(id);
    if (seenOpening !== undefined) {
      if (seenOpening === a.opening || a.opening === '0.00') return;
      issues.push(issue('ACCOUNT_DUPLICATE', 'error', { account: a.name }));
      accountRows.push({ kind: 'account', title: a.name, detail: a.group ?? '', date: null, ...sided(a.opening), action: 'skip', issues, payload: accountPayload(a, { key: 'suspense' }, null, null, null), sourceKey: id, targetId: null });
      return;
    }
    accountOpenings.set(id, a.opening);

    const existing = appLedgers.get(id);
    let placed: Placed | null;
    if (forced) placed = byKey(forced);
    else if (a.group === null && ['profitandlossac', 'profitandlossaccount'].includes(squash(a.name))) placed = byKey('reserves_surplus');
    else if (a.group === null) placed = existing ? placeAppGroup(appGroups.get(existing.groupId)!) : null;
    else placed = placeGroup(a.group);

    if (!placed) {
      if (a.group === null) {
        const u = unmatchedAccounts.get(id) ?? { name: a.name, count: 0 };
        u.count += 1;
        unmatchedAccounts.set(id, u);
      } else {
        // Counts against the group that needs an answer, which may be a parent of this one.
        let at = lower(a.group);
        for (let hop = 0; hop < 60 && !unknownGroups.has(at); hop += 1) at = lower(sourceGroups.get(at)?.parent ?? '');
        const u = unknownGroups.get(at);
        if (u) u.count += 1;
      }
      issues.push(issue('GROUP_UNKNOWN', 'error', { group: a.group ?? '' }));
      accounts.set(id, { name: a.name, cashOrBank: false, problem: true });
      accountRows.push({ kind: 'account', title: a.name, detail: a.group ?? '', date: null, ...sided(a.opening), action: 'skip', issues, payload: accountPayload(a, { key: 'suspense' }, null, null, null), sourceKey: id, targetId: null });
      return;
    }

    let target = existing;
    let name = a.name;
    if (existing) {
      const home = placeAppGroup(appGroups.get(existing.groupId)!);
      if (home.nature !== placed.nature || home.party !== placed.party) {
        target = undefined;
        name = `${a.name} (${placed.name})`;
        for (let n = 2; takenNames.has(lower(name)); n += 1) name = `${a.name} (${placed.name} ${n})`;
        takenNames.add(lower(name));
        issues.push(issue('ACCOUNT_IN_OTHER_GROUP', 'warning', { group: home.name, name }));
      } else {
        placed = home;
        name = existing.name;
        if (!existing.active) issues.push(issue('ACCOUNT_INACTIVE', 'error', { account: existing.name }));
      }
    }

    let opening: string | null = null;
    if (useOpenings) {
      if (a.opening === null) issues.push(issue('AMOUNT_INVALID', 'error', { account: a.name }));
      else if (!new Decimal(a.opening).isZero()) {
        // Stock is counted from the items; the stock account's own balance on top of it would count it twice.
        if (placed.stock && !openingStock.isZero()) stockLedgerDropped = true;
        else opening = a.opening;
      }
    }
    if (opening !== null && target && !new Decimal(target.opening).isZero() && !new Decimal(target.opening).equals(opening)) {
      issues.push(issue('OPENING_REPLACED', 'warning', { from: signedText(target.opening), to: signedText(opening) }));
    }

    const party = placed.party && !target ? partyOf(a, placed.party, issues) : null;
    let bank: AccountPayload['bank'] = null;
    if (placed.bank && !target) {
      const ifsc = ifscShape.safeParse(a.bank?.ifsc ?? '');
      // Only a plain bank account: an overdraft account sits in its own group.
      if (a.bank && ifsc.success && 'key' in placed.ref && placed.ref.key === 'bank_accounts') {
        bank = { accountNumber: a.bank.accountNumber.trim(), ifsc: ifsc.data, ...(a.bank.bankName ? { bankName: a.bank.bankName } : {}) };
      } else issues.push(issue('BANK_DETAILS_MISSING', 'warning'));
    }
    const failed = hasError(issues);
    if (opening !== null && !failed) {
      const v = new Decimal(opening);
      if (v.isPositive()) openingDebit = openingDebit.plus(v);
      else openingCredit = openingCredit.plus(v.abs());
    }
    accounts.set(id, { name, cashOrBank: placed.cashOrBank, problem: failed });
    accountRows.push({
      kind: 'account',
      title: name,
      detail: placed.name,
      date: null,
      ...sided(opening),
      action: target ? 'match' : 'create',
      issues,
      payload: accountPayload({ ...a, name }, placed.ref, opening, party, bank),
      sourceKey: id,
      targetId: target?.id ?? null,
    });
  }

  function partyOf(a: SourceAccount, partyType: 'customer' | 'supplier', issues: ImportIssue[]): NonNullable<AccountPayload['party']> {
    let gstin: string | undefined;
    if (a.gstin) {
      const g = gstinShape.safeParse(a.gstin);
      if (g.success && STATE_CODES.has(g.data.slice(0, 2))) gstin = g.data;
      else issues.push(issue('GSTIN_DROPPED', 'warning', { gstin: a.gstin }));
    }
    let stateCode = gstin?.slice(0, 2) ?? stateCodeOf(a.state);
    if (!stateCode) {
      stateCode = ctx.companyStateCode ?? '97';
      issues.push(issue('STATE_ASSUMED', 'warning', { state: PARTY_STATES.find((s) => s.code === stateCode)?.name ?? stateCode }));
    }
    const email = a.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email) ? a.email : undefined;
    if (a.email && !email) issues.push(issue('CONTACT_DROPPED', 'warning', { value: a.email }));
    let pan = gstin?.slice(2, 12);
    if (!pan && a.pan) {
      const p = panShape.safeParse(a.pan);
      if (p.success) pan = p.data;
      else issues.push(issue('CONTACT_DROPPED', 'warning', { value: a.pan }));
    }
    const pincode = a.pincode && partyDetailProblems({ stateCode, pincode: a.pincode }).length === 0 ? a.pincode : undefined;
    if (a.pincode && !pincode) issues.push(issue('CONTACT_DROPPED', 'warning', { value: a.pincode }));
    const [line1, ...rest] = a.address;
    return {
      partyType,
      stateCode,
      ...(gstin ? { gstin } : {}),
      ...(pan ? { pan } : {}),
      ...(a.phone ? { phone: a.phone } : {}),
      ...(email ? { email } : {}),
      ...(line1 ? { addressLine1: line1 } : {}),
      ...(rest.length > 0 ? { addressLine2: rest.join(', ') } : {}),
      ...(a.city ? { city: a.city } : {}),
      ...(pincode ? { pincode } : {}),
      ...(a.creditDays !== null ? { creditDays: a.creditDays } : {}),
    };
  }

  for (const a of books.accounts) planAccount(a, a.group === null ? (mapping.accounts[lower(a.name)] ?? null) : null);

  // Accounts the entries use but nobody described.
  const usedBy = new Map<string, { name: string; count: number }>();
  for (const e of sourceEntries) {
    for (const l of e.lines) {
      const id = lower(l.account);
      if (id === '' || accounts.has(id)) continue;
      const u = usedBy.get(id) ?? { name: l.account.trim(), count: 0 };
      u.count += 1;
      usedBy.set(id, u);
    }
  }
  for (const [id, u] of usedBy) {
    const existing = appLedgers.get(id);
    if (existing) {
      accounts.set(id, { name: existing.name, cashOrBank: placeAppGroup(appGroups.get(existing.groupId)!).cashOrBank, problem: !existing.active });
      continue;
    }
    planAccount(bareAccount(u.name), mapping.accounts[id] ?? null);
    const waiting = unmatchedAccounts.get(id);
    if (waiting) waiting.count = u.count;
  }

  // ---------------------------------------------------------------- entries
  const entryRows: PlanRow[] = [];
  const unknownTypes = new Map<string, { name: string; count: number }>();
  const usedNumbers = new Set(ctx.usedNumbers);
  const fingerprints = new Map<string, number>();
  const byType = new Map<ImportVoucherType, { count: number; total: Decimal }>();
  let entryTotal = ZERO;
  let already = 0;
  let stockSkipped = 0;

  sourceEntries.forEach((entry, index) => entryRows.push(planEntry(entry, index)));

  function planEntry(entry: SourceEntry, index: number): PlanRow {
    const issues: ImportIssue[] = [];
    const typeKey = lower(entry.typeName);
    let type = entry.type ?? mapping.voucherTypes[typeKey] ?? null;
    if (!type) {
      const u = unknownTypes.get(typeKey) ?? { name: entry.typeName, count: 0 };
      u.count += 1;
      unknownTypes.set(typeKey, u);
      issues.push(issue('ENTRY_TYPE_UNKNOWN', 'error', { type: entry.typeName }));
    }

    const dateProblem = dateIssue(entry.date, { ...ctx, booksStart });
    if (dateProblem) issues.push(dateProblem);

    let sum = ZERO;
    let total = ZERO;
    let unreadable = false;
    const lines: EntryPayload['lines'] = [];
    const badAccounts = new Set<string>();
    const placed: Array<{ account: PlacedAccount; amount: Decimal }> = [];
    for (const l of entry.lines) {
      if (l.amount === null) {
        unreadable = true;
        continue;
      }
      const amount = new Decimal(l.amount);
      if (amount.isZero()) continue;
      const account = accounts.get(lower(l.account));
      if (!account || account.problem) badAccounts.add(l.account || '?');
      else placed.push({ account, amount });
      sum = sum.plus(amount);
      if (amount.isPositive()) total = total.plus(amount);
      lines.push({ account: account?.name ?? l.account, debit: amount.isPositive() ? amount.toFixed(2) : '0.00', credit: amount.isNegative() ? amount.abs().toFixed(2) : '0.00' });
    }
    const stock = mapping.includeItems ? entry.stock : [];
    const stockLines: EntryPayload['stock'] = [];
    for (const s of stock) {
      const item = stockItems.get(lower(s.item));
      if (!item || !ctx.inventoryEnabled) continue;
      if (s.quantity === null) issues.push(issue('STOCK_NOT_READ', 'warning', { item: s.item }));
      else stockLines.push({ item, direction: s.direction, quantity: s.quantity, value: s.value });
    }
    if (!ctx.inventoryEnabled && stock.length > 0) stockSkipped += 1;

    if (unreadable) issues.push(issue('AMOUNT_INVALID', 'error'));
    else if (!sum.isZero()) issues.push(issue('ENTRY_UNBALANCED', 'error', { difference: sum.abs().toFixed(2) }));
    else if (lines.length < VOUCHER_MIN_LINES && !(lines.length === 0 && stock.length > 0)) issues.push(issue('ENTRY_TOO_FEW_LINES', 'error'));
    else if (lines.length > VOUCHER_MAX_LINES) issues.push(issue('ENTRY_TOO_MANY_LINES', 'error', { max: String(VOUCHER_MAX_LINES) }));
    for (const account of [...badAccounts].slice(0, 3)) issues.push(issue('ENTRY_ACCOUNT_PROBLEM', 'error', { account }));

    if (type && badAccounts.size === 0 && lines.length > 0) {
      const broken =
        (type === 'payment' && !placed.some((p) => p.account.cashOrBank && p.amount.isNegative())) ||
        (type === 'receipt' && !placed.some((p) => p.account.cashOrBank && p.amount.isPositive())) ||
        (type === 'contra' && !placed.every((p) => p.account.cashOrBank));
      if (broken) {
        issues.push(issue('ENTRY_POSTED_AS_JOURNAL', 'warning', { type }));
        type = 'journal';
      }
    }

    // Identity: the file's own id, or the entry's content plus how many identical ones came before it in this file.
    const base = entry.sourceKey ?? `fp:${createHash('sha256').update(JSON.stringify([entry.typeName, entry.date, entry.number, entry.lines.map((l) => `${lower(l.account)}|${l.amount}`).sort()])).digest('hex')}`;
    const repeat = (fingerprints.get(base) ?? 0) + 1;
    fingerprints.set(base, repeat);
    const sourceKey = repeat === 1 ? base : `${base}#${repeat}`;
    // Tally's own id twice means the same entry sits in two of the files.
    const done = ctx.importedKeys.has(sourceKey) || (entry.sourceKey !== null && repeat > 1);
    const empty = lines.length === 0 && stockLines.length === 0;

    const finalType = type ?? 'journal';
    let number = '';
    const failed = hasError(issues);
    if (done) already += 1;
    else if (!failed && !empty) {
      const token = financialYearOf(entry.date!, ctx.fyStartMonth).token;
      const own = (entry.number ?? `N${index + 1}`).slice(0, 60);
      const stem = `IMP/${TYPE_SHORT[finalType]}/${token}/${own}`;
      number = stem;
      for (let n = 2; usedNumbers.has(number); n += 1) number = `${stem}~${n}`;
      usedNumbers.add(number);
      if (number !== stem) issues.push(issue('ENTRY_NUMBER_REPEATED', 'warning', { number: own }));
      const t = byType.get(finalType) ?? { count: 0, total: ZERO };
      byType.set(finalType, { count: t.count + 1, total: t.total.plus(total) });
      entryTotal = entryTotal.plus(total);
    }
    return {
      kind: 'entry',
      title: `${entry.typeName}${entry.number ? ` ${entry.number}` : ''}`,
      detail: cut(entry.narration ?? entry.lines.map((l) => l.account).slice(0, 2).join(', '), 200) ?? '',
      date: entry.date,
      amount: total.toFixed(2),
      side: null,
      action: done || empty ? 'skip' : 'create',
      issues: done ? [] : issues,
      payload: {
        kind: 'entry',
        type: finalType,
        typeName: entry.typeName,
        date: entry.date ?? '',
        number,
        originalNumber: entry.number,
        reference: cut(entry.reference, 100),
        referenceDate: entry.referenceDate,
        narration: cut(entry.narration, 1000),
        lines,
        stock: stockLines,
      },
      sourceKey,
      targetId: null,
    };
  }

  // ---------------------------------------------------------------- the whole
  rows.push(...newGroups, ...accountRows, ...itemRows, ...entryRows);

  if (unknownGroups.size > 0) blockers.add('GROUPS_NEED_MATCHING');
  if (unmatchedAccounts.size > 0) blockers.add('ACCOUNTS_NEED_MATCHING');
  if (unknownTypes.size > 0) blockers.add('VOUCHER_TYPES_NEED_MATCHING');
  if (sourceEntries.length > BOOK_IMPORT_MAX_VOUCHERS) blockers.add('TOO_MANY_ENTRIES');
  const setsOpenings = accountRows.some((r) => (r.payload as AccountPayload).opening !== null) || !openingStock.isZero();
  if (setsOpenings && ctx.lockedThrough !== null && ctx.lockedThrough >= booksStart) blockers.add('OPENINGS_LOCKED');
  const doesSomething = setsOpenings || rows.some((r) => r.action === 'create' && !hasError(r.issues));
  if (!doesSomething && blockers.size === 0) blockers.add('NOTHING_TO_IMPORT');

  const debit = openingDebit.plus(openingStock);
  if (!debit.equals(openingCredit)) notice('OPENINGS_DIFFER', { debit: debit.toFixed(2), credit: openingCredit.toFixed(2), difference: debit.minus(openingCredit).abs().toFixed(2) });
  if (books.skipped.cancelled > 0) notice('SKIPPED_CANCELLED', { count: String(books.skipped.cancelled) });
  if (books.skipped.notAccounting > 0) notice('SKIPPED_NOT_ACCOUNTING', { count: String(books.skipped.notAccounting) });
  if (books.skipped.stockCounts > 0) notice('STOCK_COUNT_NOT_READ', { count: String(books.skipped.stockCounts) });
  if (already > 0) notice('ALREADY_IMPORTED', { count: String(already) });
  if (stockSkipped > 0) notice('STOCK_SWITCHED_OFF', { count: String(stockSkipped) });
  if (stockLedgerDropped) notice('STOCK_LEDGER_OPENING');
  if (ctx.hasVouchers) notice('BOOKS_HAVE_ENTRIES');
  if (books.accounts.length === 0 && books.entries.length > 0) notice('NO_ACCOUNTS_IN_FILE');
  if (books.entries.length === 0 && books.accounts.length > 0) notice('NO_ENTRIES_IN_FILE');
  const plain = (s: string): string => squash(s.replace(/\(.*\)/g, ''));
  if (books.companyName && plain(books.companyName) !== plain(ctx.companyName)) notice('COMPANY_NAME_DIFFERS', { file: books.companyName, company: ctx.companyName });

  const toMatch = (m: Map<string, { name: string; count: number }>): BookImportAnalysis['groupsToMatch'] =>
    [...m].map(([key, v]) => ({ key, name: v.name, count: v.count, chosen: null })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  // An answered question stays on the list, so the answer can be changed.
  const answered = (chosen: Record<string, string>, names: Map<string, string>): BookImportAnalysis['groupsToMatch'] =>
    Object.entries(chosen).filter(([key]) => names.has(key)).map(([key, value]) => ({ key, name: names.get(key)!, count: 0, chosen: value }));
  const groupNames = new Map([...books.groups.map((g) => [lower(g.name), g.name] as const), ...books.accounts.filter((a) => a.group).map((a) => [lower(a.group!), a.group!] as const)]);
  const accountNames = new Map([...books.accounts.filter((a) => a.group === null).map((a) => [lower(a.name), a.name] as const), ...[...usedBy].map(([k, v]) => [k, v.name] as const)]);
  const typeNames = new Map(sourceEntries.filter((e) => e.type === null).map((e) => [lower(e.typeName), e.typeName]));

  return {
    rows,
    analysis: {
      companyName: books.companyName,
      counts: { group: countRows(newGroups), account: countRows(accountRows), item: countRows(itemRows), entry: countRows(entryRows) },
      entriesByType: [...byType].map(([type, v]) => ({ type, count: v.count, total: v.total.toFixed(2) })).sort((a, b) => b.count - a.count),
      firstDate,
      lastDate: dates[dates.length - 1] ?? null,
      openingDate: booksStart,
      openingDebit: debit.toFixed(2),
      openingCredit: openingCredit.toFixed(2),
      openingStock: openingStock.toFixed(2),
      entryTotal: entryTotal.toFixed(2),
      groupsToMatch: [...toMatch(unknownGroups), ...answered(mapping.groups, groupNames)],
      accountsToMatch: [...toMatch(unmatchedAccounts), ...answered(mapping.accounts, accountNames)],
      voucherTypesToMatch: [...toMatch(unknownTypes), ...answered(mapping.voucherTypes, typeNames)],
      sheets,
      blockers: [...blockers],
      notices,
    },
  };
}

function bareAccount(name: string): SourceAccount {
  return { name, group: null, opening: '0.00', gstin: null, state: null, pan: null, phone: null, email: null, address: [], city: null, pincode: null, creditDays: null, bank: null };
}
function accountPayload(a: SourceAccount, group: GroupRef, opening: string | null, party: AccountPayload['party'], bank: AccountPayload['bank']): AccountPayload {
  return { kind: 'account', name: a.name, group, opening, party, bank };
}
function sided(opening: string | null): { amount: string | null; side: 'dr' | 'cr' | null } {
  if (opening === null) return { amount: null, side: null };
  const v = new Decimal(opening);
  return v.isZero() ? { amount: null, side: null } : { amount: v.abs().toFixed(2), side: v.isPositive() ? 'dr' : 'cr' };
}
function signedText(v: string): string {
  const d = new Decimal(v);
  return `${d.abs().toFixed(2)} ${d.isNegative() ? 'Cr' : 'Dr'}`;
}
