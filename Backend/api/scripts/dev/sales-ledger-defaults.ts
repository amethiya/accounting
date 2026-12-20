/**
 * T-1301 AC 4: a scratch check of `accountingService.resolveLedgerDefaults` (not shipped, not a test).
 *
 *   DATABASE_URL=... DATABASE_MIGRATION_URL=... tsx scripts/dev/sales-ledger-defaults.ts
 *
 * One transaction as the runtime role (RLS applies) against "Demo Company A", ROLLED BACK at the end.
 * It first simulates an "existing company" by removing the output-tax ledgers and the default rows.
 */
import pg from 'pg';

import { AppError } from '../../src/common/errors.js';
import { env } from '../../src/config/env.js';
import * as accountingService from '../../src/modules/accounting/accounting.service.js';
import * as mastersService from '../../src/modules/masters/masters.service.js';
import { setSessionVars } from '../../src/modules/tenancy/tenancy.session.js';

const owner = new pg.Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, max: 1 });
const app = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });

let failures = 0;
function report(label: string, ok: boolean, detail: unknown): void {
  if (!ok) failures += 1;
  console.warn(`${ok ? 'PASS' : 'FAIL'}  ${label}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

const OUTPUT_NAMES = ['Output CGST', 'Output SGST', 'Output IGST', 'Output Cess'];

async function main(): Promise<void> {
  const o = await owner.connect();
  const companyId = (await o.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`)).rows[0]?.id;
  const userId = (await o.query<{ id: string }>(`SELECT id FROM users WHERE email = 'demo-accountant-manager@demo.booksERP.test'`)).rows[0]?.id;
  o.release();
  if (!companyId || !userId) throw new Error('Run the demo seed first.');

  const client = await app.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const ctx = { client, companyId, actor: { userId } };
    const keys = ['sales', 'output_cgst', 'output_sgst', 'output_igst', 'output_cess'] as const;

    const wipe = async (): Promise<void> => {
      await client.query(`DELETE FROM accounting_ledger_defaults WHERE company_id = $1 AND key <> 'sales'`, [companyId]);
      await client.query(`DELETE FROM ledgers WHERE company_id = $1 AND name = ANY($2::text[])`, [companyId, OUTPUT_NAMES]);
    };
    const state = async () =>
      (
        await client.query<{ key: string; name: string; group: string; is_system: boolean }>(
          `SELECT d.key, l.name, g.name AS "group", l.is_system FROM accounting_ledger_defaults d
             JOIN ledgers l ON l.id = d.ledger_id JOIN ledger_groups g ON g.id = l.group_id
            WHERE d.company_id = $1 ORDER BY d.key`,
          [companyId],
        )
      ).rows;
    const ledgerCount = async () => Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM ledgers WHERE company_id = $1`, [companyId])).rows[0]!.n);

    // Existing company: "Sales" still mapped, the four output ledgers absent.
    await wipe();
    const before = await ledgerCount();
    const first = await accountingService.resolveLedgerDefaults(ctx, keys);
    const afterFirst = await state();
    report('first call creates the four output ledgers under Duties & Taxes', afterFirst.filter((r) => r.group === 'Duties & Taxes').length === 4 && (await ledgerCount()) === before + 4, afterFirst);
    report('Sales is linked (adopted, not created)', first.sales.name === 'Sales' && afterFirst.some((r) => r.key === 'sales' && r.group === 'Sales Accounts'), first.sales);
    report('created ledgers are system ledgers', afterFirst.filter((r) => r.key.startsWith('output_')).every((r) => r.is_system), afterFirst.map((r) => r.is_system));

    const countAfterFirst = await ledgerCount();
    const second = await accountingService.resolveLedgerDefaults(ctx, keys);
    report('second call creates nothing and returns the same ids', (await ledgerCount()) === countAfterFirst && keys.every((k) => second[k].id === first[k].id), second);

    // Conflict: "Output CGST" exists under Indirect Expenses.
    await client.query('SAVEPOINT conflict');
    await wipe();
    const groups = await mastersService.listSystemGroupIds(client, companyId);
    await mastersService.createLedger(client, companyId, { name: 'Output CGST', groupId: groups['indirect_expenses']! }, { userId });
    try {
      await accountingService.resolveLedgerDefaults(ctx, ['output_cgst']);
      report('name clash in another group fails', false, 'no error thrown');
    } catch (err) {
      const ok = err instanceof AppError && err.reason === 'ACCOUNTING_LEDGER_DEFAULT_CONFLICT' && err.params?.key === 'output_cgst';
      report('name clash in another group fails with ACCOUNTING_LEDGER_DEFAULT_CONFLICT', ok, err instanceof AppError ? { reason: err.reason, params: err.params, status: err.statusCode } : String(err));
    }
    await client.query('ROLLBACK TO SAVEPOINT conflict');
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await owner.end();
    await app.end();
  }
  console.warn(failures === 0 ? '\nAll checks passed (transaction rolled back).' : `\n${failures} check(s) FAILED.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
