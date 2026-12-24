import type { Pool, PoolClient } from 'pg';

import { addDays, financialYearOf } from '../../modules/accounting/accounting.rules.js';
import * as accounting from '../../modules/accounting/accounting.service.js';
import type { AccountingCtx, VoucherInput } from '../../modules/accounting/accounting.types.js';
import * as masters from '../../modules/masters/masters.service.js';

/**
 * T-0802 — demo accounting data for Demo Company A, written through the one
 * posting path (`postVoucher`) so the data is valid by construction:
 *
 *   - a bank ledger with a Masters opening balance and NO matching capital
 *     opening, so the trial balance shows a "difference in opening balances";
 *   - 12 ordinary posted vouchers across two financial years (journal,
 *     payment, receipt, contra), plus one draft, one voided voucher and one
 *     reversed voucher (with its reversal journal);
 *   - the period locked through the end of the previous FY's first month.
 *
 * Idempotent: skipped once the company has any voucher. Runs in one
 * transaction on a pooled client (the seed connects as the owner role, so RLS
 * does not apply), because the engine's deferred balance trigger needs one.
 */

interface Spec {
  type: VoucherInput['type'];
  date: string;
  narration: string;
  debit: [string, string];
  credit: [string, string];
}

const BANK = 'HDFC Bank';
const CAPITAL = 'Owner Capital';

export async function seedAccountingDemo(pool: Pool, companyId: string, userId: string): Promise<{ vouchers: number } | null> {
  const client = await pool.connect();
  try {
    const existing = await client.query<{ n: string }>('SELECT count(*)::text AS n FROM vouchers WHERE company_id = $1', [companyId]);
    if (Number(existing.rows[0]?.n ?? '0') > 0) return null;

    await client.query('BEGIN');
    try {
      const count = await seed(client, companyId, userId);
      await client.query('COMMIT');
      return { vouchers: count };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } finally {
    client.release();
  }
}

async function seed(client: PoolClient, companyId: string, userId: string): Promise<number> {
  const ctx: AccountingCtx = { client, companyId, actor: { userId } };
  const actor = { userId };

  // Dates are relative to the books' clock, so the data stays inside the allowed window.
  const { rows } = await client.query<{ today: string; m: number }>(
    `SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS today,
            (SELECT financial_year_start_month::int FROM companies WHERE id = $1) AS m`,
    [companyId],
  );
  const today = rows[0]!.today;
  const startMonth = rows[0]!.m;
  const currentFy = financialYearOf(today, startMonth);
  const previousFy = financialYearOf(addDays(currentFy.startDate, -1), startMonth);
  const inPrev = (offsetDays: number): string => addDays(previousFy.startDate, offsetDays);
  const inCurrent = (offsetDays: number): string => addDays(currentFy.startDate, offsetDays);
  // Never later than today, even early in the FY.
  const cappedCurrent = (offsetDays: number): string => {
    const d = inCurrent(offsetDays);
    return d > today ? today : d;
  };

  await accounting.setBooksStart(ctx, previousFy.startDate);

  // Ledgers: a bank account with an opening balance, and an owner's capital ledger without one.
  const groups = await masters.listSystemGroupIds(client, companyId);
  const existingLedgers = new Map((await masters.listReportLedgers(client, companyId)).map((l) => [l.name, l.id]));
  const ensureLedger = async (name: string, groupKey: string, opening?: string): Promise<string> => {
    const found = existingLedgers.get(name);
    if (found) return found;
    const created = await masters.createLedger(
      client,
      companyId,
      { name, groupId: groups[groupKey]!, ...(opening ? { openingBalance: opening, openingDrCr: 'dr' as const } : {}) },
      actor,
    );
    existingLedgers.set(name, created.id);
    return created.id;
  };
  await ensureLedger(BANK, 'bank_accounts', '100000.00');
  await ensureLedger(CAPITAL, 'capital_account');
  const id = (name: string): string => {
    const found = existingLedgers.get(name);
    if (!found) throw new Error(`Demo ledger "${name}" is missing.`);
    return found;
  };

  const postAll = async (specs: Spec[]): Promise<Awaited<ReturnType<typeof accounting.postVoucher>>[]> => {
    const out = [];
    for (const s of specs) {
      out.push(
        await accounting.postVoucher(
          ctx,
          {
            type: s.type,
            date: s.date,
            narration: s.narration,
            lines: [
              { ledgerId: id(s.debit[0]), debit: s.debit[1], credit: '0' },
              { ledgerId: id(s.credit[0]), debit: '0', credit: s.credit[1] },
            ],
          },
          { approvedBy: userId },
        ),
      );
    }
    return out;
  };

  // The twelve ordinary vouchers: seven in the previous FY, five in the current one.
  const posted = await postAll([
    { type: 'receipt', date: inPrev(9), narration: 'Cash sales banked', debit: [BANK, '50000.00'], credit: ['Sales', '50000.00'] },
    { type: 'payment', date: inPrev(34), narration: 'Rent for May', debit: ['Rent', '15000.00'], credit: [BANK, '15000.00'] },
    { type: 'journal', date: inPrev(75), narration: 'Goods bought on owner credit', debit: ['Purchase', '20000.00'], credit: [CAPITAL, '20000.00'] },
    { type: 'contra', date: inPrev(91), narration: 'Cash withdrawn from bank', debit: ['Cash', '10000.00'], credit: [BANK, '10000.00'] },
    { type: 'receipt', date: inPrev(164), narration: 'Counter sales', debit: ['Cash', '30000.00'], credit: ['Sales', '30000.00'] },
    { type: 'payment', date: inPrev(233), narration: 'Staff salaries', debit: ['Salaries & Wages', '25000.00'], credit: [BANK, '25000.00'] },
    { type: 'journal', date: inPrev(305), narration: 'Electricity paid by owner', debit: ['Electricity & Water', '3000.00'], credit: [CAPITAL, '3000.00'] },
    { type: 'receipt', date: cappedCurrent(7), narration: 'Sales banked', debit: [BANK, '70000.00'], credit: ['Sales', '70000.00'] },
    { type: 'payment', date: cappedCurrent(43), narration: 'Rent for May', debit: ['Rent', '15000.00'], credit: [BANK, '15000.00'] },
    { type: 'contra', date: cappedCurrent(62), narration: 'Cash deposited', debit: [BANK, '20000.00'], credit: ['Cash', '20000.00'] },
    { type: 'journal', date: cappedCurrent(110), narration: 'Internet paid by owner', debit: ['Telephone & Internet', '1200.00'], credit: [CAPITAL, '1200.00'] },
    { type: 'payment', date: cappedCurrent(160), narration: 'Accountant fees', debit: ['Professional & Legal Fees', '8000.00'], credit: [BANK, '8000.00'] },
  ]);

  // One voided voucher.
  const [toVoid] = await postAll([
    { type: 'receipt', date: cappedCurrent(100), narration: 'Posted to the wrong ledger', debit: [BANK, '5000.00'], credit: ['Sales', '5000.00'] },
  ]);
  await accounting.voidVoucher(ctx, toVoid!.id, { expectedVersion: toVoid!.version, reason: 'Entered twice by mistake' });

  // One reversed voucher, with its reversal journal.
  const [toReverse] = await postAll([
    { type: 'journal', date: cappedCurrent(120), narration: 'Stationery bought by owner', debit: ['Printing & Stationery', '2000.00'], credit: [CAPITAL, '2000.00'] },
  ]);
  await accounting.reverseVoucher(ctx, toReverse!.id, { expectedVersion: toReverse!.version, date: cappedCurrent(125) });

  // One draft.
  await accounting.createDraftVoucher(ctx, {
    type: 'payment',
    date: cappedCurrent(170),
    narration: 'Rent, awaiting approval',
    lines: [
      { ledgerId: id('Rent'), debit: '15000.00', credit: '0' },
      { ledgerId: id(BANK), debit: '0', credit: '15000.00' },
    ],
  });

  // Lock last, so nothing above is refused: through the end of the previous FY's first month.
  const firstMonthEnd = addDays(monthAfter(previousFy.startDate), -1);
  await accounting.setPeriodLock(ctx, { lockedThrough: firstMonthEnd, expectedLockedThrough: null });

  return posted.length + 3;
}

/** The first day of the month after `date`'s month. */
function monthAfter(date: string): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}
