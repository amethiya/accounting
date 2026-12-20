import { Pool } from 'pg';

import { env } from '../../config/env.js';

/**
 * T-1101 — SCRATCH-ONLY scale seed for the practice review queue. NOT run by
 * `pnpm db:seed`; invoked by `pnpm db:seed:review-scale` against a scratch
 * database, after `pnpm db:seed` (it reuses the demo firm and demo users).
 *
 * One firm (Demo CA Firm), 1,000 client companies with active engagements
 * (direct inserts, no Masters provisioning: only the queue is exercised),
 * 50,000 SUBMITTED items spread over them with realistic dates and amounts
 * (half of the submit times are rounded to the hour so ties on `submitted_at`
 * exist), 5,000 RETURNED, 20,000 decided, and demo-ca-staff assigned to 40 of
 * the clients. Decided items are `approved` (not `posted`): a posted item needs
 * a real voucher row (FK), and the queue treats both the same (T-1101 D4).
 *
 * Idempotent: it does nothing once the 1,000 "Scale Client" companies exist.
 * Runs as the table owner in a platform-scope session (RLS is forced).
 */
const CLIENTS = 1000;
const SUBMITTED = 50_000;
const RETURNED = 5_000;
const DECIDED = 20_000;
const STAFF_CLIENTS = 40;

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, max: 1 });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.scope_type', 'platform', true)");

    const firm = (await db.query<{ id: string; partner_id: string }>("SELECT id, partner_id FROM ca_firms WHERE name = 'Demo CA Firm'")).rows[0];
    if (!firm) throw new Error('Run `pnpm db:seed` first: "Demo CA Firm" was not found.');
    const have = Number((await db.query<{ n: string }>("SELECT count(*)::text AS n FROM companies WHERE name LIKE 'Scale Client %'")).rows[0]!.n);
    if (have >= CLIENTS) {
      console.warn(`Scale seed already present (${have} clients); nothing to do.`);
      await db.query('ROLLBACK');
      return;
    }
    const submitters = (
      await db.query<{ id: string }>("SELECT id FROM users WHERE email ~ '^demo-(article-intern|data-entry-operator|ca-staff)@' ORDER BY email")
    ).rows.map((r) => r.id);
    if (submitters.length === 0) throw new Error('No demo submitter users found.');

    await db.query(
      `INSERT INTO companies (partner_id, ca_firm_id, name, gstin)
       SELECT $1, $2, 'Scale Client ' || lpad(n::text, 4, '0'), '29SCALE' || lpad(n::text, 4, '0') || 'A1Z5'
         FROM generate_series(1, $3) n`,
      [firm.partner_id, firm.id, CLIENTS],
    );
    await db.query(
      `INSERT INTO ca_firm_clients (ca_firm_id, company_id, partner_id)
       SELECT $1, c.id, $2 FROM companies c WHERE c.name LIKE 'Scale Client %'`,
      [firm.id, firm.partner_id],
    );
    const staff = (await db.query<{ id: string }>("SELECT id FROM users WHERE email ~ '^demo-ca-staff@'")).rows[0];
    if (staff) {
      await db.query(
        `INSERT INTO ca_firm_client_staff (engagement_id, ca_firm_id, company_id, user_id)
         SELECT e.id, e.ca_firm_id, e.company_id, $2
           FROM ca_firm_clients e JOIN companies c ON c.id = e.company_id
          WHERE e.ca_firm_id = $1 AND c.name LIKE 'Scale Client %'
          ORDER BY c.name LIMIT $3`,
        [firm.id, staff.id, STAFF_CLIENTS],
      );
    }

    // One set-based insert per state. `rn` spreads items over the clients and the three document types.
    const insertItems = async (state: 'submitted' | 'returned' | 'approved', count: number, tag: string): Promise<void> => {
      await db.query(
        `WITH clients AS (SELECT id, row_number() OVER (ORDER BY name) AS k FROM companies WHERE name LIKE 'Scale Client %'),
              subs AS (SELECT id, row_number() OVER (ORDER BY id) AS k FROM unnest($4::uuid[]) AS id),
              gen AS (
                SELECT n,
                       now() - (random() * interval '10 days') AS ts,
                       (ARRAY['manual_voucher','manual_voucher','manual_voucher','receipt','payment'])[1 + (n % 5)] AS dtype,
                       round((random() * 250000)::numeric, 2) AS amt
                  FROM generate_series(1, $2) n
              )
         INSERT INTO review_items (company_id, document_type, document_id, module, state, policy, policy_source, route, ca_firm_id,
                                   submission_count, created_by, submitted_by, submitted_at, state_changed_at, description, counterparty_name,
                                   document_date, amount, document_number, warning_codes)
         SELECT c.id, g.dtype, gen_random_uuid(), CASE WHEN g.dtype = 'manual_voucher' THEN 'accounting' ELSE 'banking' END,
                $1::review_state, 'practice', 'company', 'practice', $3, 1, s.id, s.id,
                CASE WHEN g.n % 2 = 0 THEN date_trunc('hour', g.ts) ELSE g.ts END,
                CASE WHEN $6::text = 'submitted' THEN g.ts ELSE now() - (random() * interval '25 days') END,
                'Scale ' || $5 || ' ' || g.n || (ARRAY[' rent',' office supplies',' consulting fee',' travel',' bank charges'])[1 + (g.n % 5)],
                (ARRAY['Acme Traders','Bharat Stores','Citadel Services','Delta Logistics','Eastern Foods'])[1 + (g.n % 5)],
                current_date - (random() * 90)::int, g.amt, 'SC-' || $5 || '-' || g.n,
                CASE WHEN g.n % 10 < 3 THEN ARRAY['JOURNAL_TOUCHES_CASH_BANK']::text[] ELSE '{}'::text[] END
           FROM gen g
           JOIN clients c ON c.k = 1 + (g.n % ${CLIENTS})
           JOIN subs s ON s.k = 1 + (g.n % (SELECT count(*) FROM subs))`,
        [state, count, firm.id, submitters, tag, state],
      );
    };
    await insertItems('submitted', SUBMITTED, 'S');
    await insertItems('returned', RETURNED, 'R');
    await insertItems('approved', DECIDED, 'D');
    await db.query('COMMIT');
    await db.query('ANALYZE review_items');
    console.warn(`Scale seed complete: ${CLIENTS} clients, ${SUBMITTED} submitted, ${RETURNED} returned, ${DECIDED} decided.`);
  } catch (err) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error('Scale seed failed:', err);
  process.exitCode = 1;
});
