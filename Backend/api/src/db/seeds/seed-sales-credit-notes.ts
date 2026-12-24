import type { Pool, PoolClient } from 'pg';

import { permissionsForRole, type PermissionKey } from './permission-matrix.js';
import { userIdOf, type SeedDb } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as review from '../../modules/review/review.service.js';
import * as creditNotes from '../../modules/sales/sales.credit-notes.service.js';
import '../../modules/sales/sales.credit-notes.review.js';
import * as core from '../../modules/sales/sales.documents.service.js';
import { INVOICE_SPEC } from '../../modules/sales/sales.invoices.service.js';

/**
 * T-1305 demo credit notes, written ENTIRELY through service functions (the sales credit-note
 * service, the review engine) in a widened (platform) session on the owner connection, like
 * `seed-sales.ts`. Company A (practice, Demo CA Firm) only:
 *   - a POSTED sales return against the seeded inter-state invoice (one unit of the gadget back
 *     into stock), raised by demo-sales-user and approved by demo-ca-manager through the firm;
 *   - a SUBMITTED value adjustment (100.00) against the seeded intra-state invoice, raised by
 *     demo-sales-user and awaiting the firm.
 * Idempotent: each note is found by its fixed reason text and skipped when it exists. Needs
 * `seed-sales.ts` to have run first.
 */

const REASON_RETURN = 'Seed: one gadget returned, damaged in transit.';
const REASON_ADJUSTMENT = 'Seed: price difference agreed after delivery.';

interface Actor {
  userId: string;
  roleSlug: string;
  via: { scopeType: 'company' | 'ca_firm'; scopeId: string };
}

export async function seedSalesCreditNotesDemo(db: SeedDb, pool: Pool): Promise<{ documents: number }> {
  const idOf = async (name: string, table: 'companies' | 'ca_firms'): Promise<string> => {
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE name = $1`, [name]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Seed credit notes: "${name}" was not found; run the demo, review, inventory and sales seeds first.`);
    return id;
  };
  const firmId = await idOf('Demo CA Firm', 'ca_firms');
  const companyA = await idOf('Demo Company A', 'companies');
  const actor = async (slug: string, roleSlug: string, via: Actor['via']): Promise<Actor> => ({ userId: await userIdOf(db, slug), roleSlug, via });
  const sales = await actor('sales-user', 'sales-user', { scopeType: 'company', scopeId: companyA });
  const manager = await actor('ca-manager', 'ca-manager', { scopeType: 'ca_firm', scopeId: firmId });

  const client = await pool.connect();
  let documents = 0;
  try {
    await client.query('BEGIN');
    // Widened session for this transaction only (the audit, review and sales tables are row-level secured).
    await client.query("SELECT set_config('app.scope_type', 'platform', true)");
    trackRequestClient(client);
    try {
      documents = await seedCompanyA(client, companyA, sales, manager);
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
  const { rows } = await client.query(`SELECT 1 FROM sales_documents WHERE company_id = $1 AND doc_type = 'credit_note' AND reason = $2 LIMIT 1`, [companyId, reason]);
  return rows.length > 0;
}

/** The seeded posted invoice of a customer, found by its seed note. */
async function invoiceByNote(client: PoolClient, companyId: string, note: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM sales_documents WHERE company_id = $1 AND doc_type = 'sales_invoice' AND status = 'posted' AND notes = $2 LIMIT 1`,
    [companyId, note],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error(`Seed credit notes: the posted invoice "${note}" was not found; run the sales seed first.`);
  return id;
}

async function seedCompanyA(client: PoolClient, companyId: string, salesUser: Actor, manager: Actor): Promise<number> {
  const maker = ctxOf(client, companyId, salesUser);
  const reviewer = ctxOf(client, companyId, manager);
  const date = (await client.query<{ d: string }>("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d")).rows[0]!.d;
  let created = 0;

  // 1. A posted sales return: one of the five gadgets on the inter-state (Bengaluru) invoice.
  if (!(await exists(client, companyId, REASON_RETURN))) {
    const invoiceId = await invoiceByNote(client, companyId, 'Gadgets, delivered to Bengaluru');
    const { id } = await creditNotes.createFromInvoice(maker, invoiceId, { kind: 'return' });
    const draft = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    await creditNotes.updateDraft(
      maker,
      id,
      { date, kind: 'return', reason: REASON_RETURN, lines: draft.lines.map((l) => ({ sourceLineId: l.source!.lineId, quantity: '1' })) },
      draft.version,
    );
    const ready = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    const submitted = await review.submit(maker, { documentType: 'credit_note', documentId: id, documentVersion: ready.version });
    await review.open(reviewer, submitted.item.id);
    await review.approve(reviewer, submitted.item.id, { expectedVersion: submitted.item.version, confirmed: true });
    created += 1;
  }

  // 2. A submitted value adjustment of 100.00 on the first line of the intra-state (Sharma) invoice.
  if (!(await exists(client, companyId, REASON_ADJUSTMENT))) {
    const invoiceId = await invoiceByNote(client, companyId, 'Widgets for the Pune branch');
    const { id } = await creditNotes.createFromInvoice(maker, invoiceId, { kind: 'adjustment' });
    const invoice = await core.getDetail(maker, INVOICE_SPEC, invoiceId);
    const first = invoice.lines[0];
    if (!first) throw new Error('Seed credit notes: the Pune invoice has no lines.');
    const draft = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    await creditNotes.updateDraft(maker, id, { date, kind: 'adjustment', reason: REASON_ADJUSTMENT, lines: [{ sourceLineId: first.id, amount: '100.00' }] }, draft.version);
    const ready = await core.getDetail(maker, creditNotes.CREDIT_NOTE_SPEC, id);
    await review.submit(maker, { documentType: 'credit_note', documentId: id, documentVersion: ready.version });
    created += 1;
  }
  return created;
}
