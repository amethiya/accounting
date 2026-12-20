import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { ensureAssignment, ensureDemoUser, ensureMembership, roleIdOf, userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import { addDays } from '../../modules/accounting/accounting.rules.js';
import * as accounting from '../../modules/accounting/accounting.service.js';
import type { AccountingCtx, VoucherInput } from '../../modules/accounting/accounting.types.js';
import '../../modules/accounting/accounting.review-adapter.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as review from '../../modules/review/review.service.js';

/**
 * T-1002 — demo review data, written ENTIRELY through the service functions
 * (the voucher engine and the review engine), never raw inserts into review
 * tables, in a widened (platform) session on the owner connection.
 *
 *   Company A (practice, Demo CA Firm): drafts by demo-data-entry-operator:
 *     three SUBMITTED (one touching a bank ledger: JOURNAL_TOUCHES_CASH_BANK),
 *     one RETURNED by demo-ca-manager ("Use the Rent ledger, not Office
 *     Expenses"), one POSTED (approved by demo-ca-manager), one plain draft.
 *   Company B (practice): demo-b-operator with two submitted journals.
 *   Company D (internal): demo-d-owner + demo-d-accountant; two journals
 *     submitted by the accountant, awaiting the owner.
 *
 * Idempotent: each document carries a `[seed-review] <key>` narration marker
 * and is skipped once it exists. Notification hooks run after COMMIT, like a
 * request (no handler is registered, so nothing happens).
 */

const MARK = '[seed-review]';
const DEMO_FIRM = 'Demo CA Firm';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

interface Spec {
  key: string;
  type: VoucherInput['type'];
  debit: [string, string];
  credit: [string, string];
  /** What to do with it, in order. */
  flow: 'draft' | 'submitted' | 'returned' | 'posted';
}

export async function seedReviewDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed review: "${name}" was not found; run the demo seed first.`);
    return id;
  };
  const firmId = await idOf(DEMO_FIRM, 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const companyB = await idOf('Demo Company B', 'companies');
  const companyD = await idOf('Demo Company D', 'companies');

  // New users: B's operator, and D's owner and accountant (Company D reviews internally).
  const grant = async (slug: string, name: string, roleSlug: string, companyId: string): Promise<void> => {
    const userId = await ensureDemoUser(db, slug, name);
    await ensureAssignment(db, { userId, roleId: await roleIdOf(db, roleSlug), scopeType: 'company', scopeId: companyId });
    await ensureMembership(db, userId, companyId);
  };
  await grant('b-operator', 'Data-Entry Operator, Company B', 'data-entry-operator', companyB);
  await grant('d-owner', 'Business Owner, Company D', 'business-owner', companyD);
  await grant('d-accountant', 'Accountant, Company D', 'accountant-manager', companyD);

  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const operatorA = await actor('data-entry-operator', 'data-entry-operator', { scopeType: 'company', scopeId: companyA });
  const managerA = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });
  const operatorB = await actor('b-operator', 'data-entry-operator', { scopeType: 'company', scopeId: companyB });
  const accountantD = await actor('d-accountant', 'accountant-manager', { scopeType: 'company', scopeId: companyD });

  let documents = 0;
  documents += await run(pool, companyA, operatorA, managerA, [
    { key: 'A1 Rent for the month', type: 'journal', debit: ['Rent', '12000.00'], credit: ['Owner Capital', '12000.00'], flow: 'submitted' },
    { key: 'A2 Rent paid from bank', type: 'journal', debit: ['Rent', '8000.00'], credit: ['HDFC Bank', '8000.00'], flow: 'submitted' },
    { key: 'A3 Purchases on credit', type: 'journal', debit: ['Purchase', '3000.00'], credit: ['Owner Capital', '3000.00'], flow: 'submitted' },
    { key: 'A4 Office expenses', type: 'journal', debit: ['Purchase', '1500.00'], credit: ['Owner Capital', '1500.00'], flow: 'returned' },
    { key: 'A5 Previous month rent', type: 'journal', debit: ['Rent', '20000.00'], credit: ['Owner Capital', '20000.00'], flow: 'posted' },
    { key: 'A6 Unsubmitted draft', type: 'journal', debit: ['Rent', '500.00'], credit: ['Owner Capital', '500.00'], flow: 'draft' },
  ]);
  documents += await run(pool, companyB, operatorB, null, [
    { key: 'B1 Rent for the month', type: 'journal', debit: ['Rent', '6500.00'], credit: ['Cash', '6500.00'], flow: 'submitted' },
    { key: 'B2 Purchases adjustment', type: 'journal', debit: ['Purchase', '2200.00'], credit: ['Sales', '2200.00'], flow: 'submitted' },
  ]);
  documents += await run(pool, companyD, accountantD, null, [
    { key: 'D1 Rent for the month', type: 'journal', debit: ['Rent', '9000.00'], credit: ['Sales', '9000.00'], flow: 'submitted' },
    { key: 'D2 Purchases adjustment', type: 'journal', debit: ['Purchase', '4100.00'], credit: ['Sales', '4100.00'], flow: 'submitted' },
  ]);
  return { documents };
}

function ctxFor(client: PoolClient, companyId: string, actor: Actor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

async function run(pool: Pool, companyId: string, maker: Actor, firmReviewer: Actor | null, specs: Spec[]): Promise<number> {
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit and review tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      count = await seed(client, companyId, maker, firmReviewer, specs);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      takeAfterCommit(client);
      throw err;
    }
    for (const action of takeAfterCommit(client)) await action();
  } finally {
    client.release();
  }
  return count;
}

async function seed(client: PoolClient, companyId: string, maker: Actor, firmReviewer: Actor | null, specs: Spec[]): Promise<number> {
  const { rows } = await client.query<{ today: string }>("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS today");
  const today = rows[0]!.today;
  const ledgers = new Map((await masters.listReportLedgers(client, companyId)).map((l) => [l.name, l.id]));
  const ledger = (name: string): string => {
    const id = ledgers.get(name);
    if (!id) throw new Error(`Seed review: ledger "${name}" is missing for the company.`);
    return id;
  };
  const accountingCtx: AccountingCtx = { client, companyId, actor: { userId: maker.userId } };
  const makerCtx = ctxFor(client, companyId, maker);
  let created = 0;

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i]!;
    const narration = `${MARK} ${spec.key}`;
    const exists = await client.query('SELECT 1 FROM vouchers WHERE company_id = $1 AND narration = $2', [companyId, narration]);
    if (exists.rowCount && exists.rowCount > 0) continue;

    const draft = await accounting.createDraftVoucher(accountingCtx, {
      type: spec.type,
      date: addDays(today, -(i % 3)),
      narration,
      lines: [
        { ledgerId: ledger(spec.debit[0]), debit: spec.debit[1], credit: '0' },
        { ledgerId: ledger(spec.credit[0]), debit: '0', credit: spec.credit[1] },
      ],
    });
    created += 1;
    if (spec.flow === 'draft') continue;

    const submitted = await review.submit(makerCtx, { documentType: 'manual_voucher', documentId: draft.id, documentVersion: draft.version });
    if (spec.flow === 'submitted') continue;

    if (!firmReviewer) throw new Error('Seed review: a reviewer is needed for this flow.');
    const reviewerCtx = ctxFor(client, companyId, firmReviewer);
    await review.open(reviewerCtx, submitted.item.id);
    if (spec.flow === 'returned') {
      await review.reject(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, comment: 'Use the Rent ledger, not Office Expenses.' });
    } else {
      await review.approve(reviewerCtx, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    }
  }
  return created;
}
