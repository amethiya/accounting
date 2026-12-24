import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import { BILL_SPEC } from '../../modules/purchase/purchase.bills.service.js';
import * as debitNotes from '../../modules/purchase/purchase.debit-notes.service.js';
import '../../modules/purchase/purchase.debit-notes.review.js';
import * as core from '../../modules/purchase/purchase.documents.service.js';
import * as review from '../../modules/review/review.service.js';

/**
 * T-1405 demo debit notes, written ENTIRELY through service functions (the debit-note service, the
 * review engine) in a widened (platform) session on the owner connection, like `seed-purchase.ts`.
 * Company A (practice, Demo CA Firm) only:
 *   - a POSTED purchase return against the seeded intra-state bill (2 of the 10 widgets back to the
 *     supplier), raised by demo-data-entry-operator and approved by demo-ca-manager through the firm;
 *   - a SUBMITTED value adjustment (100.00) against the seeded inter-state bill, raised by
 *     demo-data-entry-operator and awaiting the firm.
 * Idempotent: each note is found by its fixed reason text and skipped when it exists. Needs
 * `seed-purchase.ts` to have run first.
 */

const REASON_RETURN = 'Seed: two widgets returned, wrong specification.';
const REASON_ADJUSTMENT = 'Seed: supplier allowed a price reduction.';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedPurchaseDebitNotesDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed debit notes: "${name}" was not found; run the demo, review, inventory, sales and purchase seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const operator = await actor('data-entry-operator', 'data-entry-operator', { scopeType: 'company', scopeId: companyA });
  const manager = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });

  const client = await pool.connect();
  let documents = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit, review and purchase tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      documents = await seedCompanyA(client, companyA, operator, manager);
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
  return { documents };
}

function ctxOf(client: PoolClient, companyId: string, actor: Actor): review.ReviewCtx {
  return {
    client,
    companyId,
    actor: { userId: actor.userId },
    via: actor.via,
    permissions: new Set<PermissionKey>(permissionsForRole(actor.roleSlug)),
  };
}

async function exists(client: PoolClient, companyId: string, reason: string): Promise<boolean> {
  const { rows } = await client.query(`SELECT 1 FROM purchase_documents WHERE company_id = $1 AND doc_type = 'debit_note' AND reason = $2 LIMIT 1`, [companyId, reason]);
  return rows.length > 0;
}

/** The seeded posted bill, found by its supplier bill number. */
async function billBySupplierNumber(client: PoolClient, companyId: string, supplierBillNumber: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM purchase_documents WHERE company_id = $1 AND doc_type = 'purchase_bill' AND status = 'posted' AND supplier_bill_number = $2 LIMIT 1`,
    [companyId, supplierBillNumber],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed debit notes: the posted bill "${supplierBillNumber}" was not found; run the purchase seed first.`);
  return id;
}

async function seedCompanyA(client: PoolClient, companyId: string, operator: Actor, manager: Actor): Promise<number> {
  const maker = ctxOf(client, companyId, operator);
  const reviewer = ctxOf(client, companyId, manager);
  const date = (await client.query<{ d: string }>("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d")).rows[0]!.d;
  let created = 0;

  // 1. A posted purchase return: two of the ten widgets on the intra-state (Mehta Steel) bill.
  if (!(await exists(client, companyId, REASON_RETURN))) {
    const billId = await billBySupplierNumber(client, companyId, 'MS/2026/101');
    const { id } = await debitNotes.createFromBill(maker, billId, { kind: 'return' });
    const draft = await core.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.updateDraft(
      maker,
      id,
      { date, kind: 'return', reason: REASON_RETURN, lines: draft.lines.map((l) => ({ sourceLineId: l.source!.lineId, quantity: '2', ...(l.godown ? { godownId: l.godown.id } : {}) })) },
      draft.version,
    );
    const ready = await core.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    const submitted = await review.submit(maker, { documentType: 'debit_note', documentId: id, documentVersion: ready.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    created += 1;
  }

  // 2. A submitted value adjustment of 100.00 on the first line of the inter-state (Karnataka) bill.
  if (!(await exists(client, companyId, REASON_ADJUSTMENT))) {
    const billId = await billBySupplierNumber(client, companyId, 'KC-7781');
    const { id } = await debitNotes.createFromBill(maker, billId, { kind: 'adjustment' });
    const bill = await core.getDetail(maker, BILL_SPEC, billId);
    const first = bill.lines[0];
    if (!first) throw new Error('Seed debit notes: the Karnataka bill has no lines.');
    const draft = await core.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    await debitNotes.updateDraft(maker, id, { date, kind: 'adjustment', reason: REASON_ADJUSTMENT, lines: [{ sourceLineId: first.id, amount: '100.00' }] }, draft.version);
    const ready = await core.getDetail(maker, debitNotes.DEBIT_NOTE_SPEC, id);
    await review.submit(maker, { documentType: 'debit_note', documentId: id, documentVersion: ready.version });
    created += 1;
  }
  return created;
}
