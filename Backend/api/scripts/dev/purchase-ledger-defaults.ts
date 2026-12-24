/**
 * T-1401 AC 4: a scratch check of the M6 ledger defaults (not shipped, not a test).
 *
 *   DATABASE_URL=... DATABASE_MIGRATION_URL=... tsx scripts/dev/purchase-ledger-defaults.ts
 *
 * One transaction as the runtime role (RLS applies) against "Demo Company A", ROLLED BACK at the end.
 * It first simulates an "existing company" by removing the nine purchase mappings and the eight Input and
 * RCM Payable ledgers (the seeded "Purchase" ledger stays), then resolves them, then runs the new-company
 * provisioning path. Also reports that every other company already has every key.
 */
import { LEDGER_DEFAULT_KEYS } from '@books/shared';
import pg from 'pg';

import { env } from '../../src/config/env.js';
import * as accountingService from '../../src/modules/accounting/accounting.service.js';
import { setSessionVars } from '../../src/modules/tenancy/tenancy.session.js';

const owner = new pg.Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, max: 1 });
const app = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });

let failures = 0;
function report(label: string, ok: boolean, detail: unknown): void {
  if (!ok) failures += 1;
  console.warn(`${ok ? 'PASS' : 'FAIL'}  ${label}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

const PURCHASE_KEYS = ['purchase', 'input_cgst', 'input_sgst', 'input_igst', 'input_cess', 'rcm_cgst_payable', 'rcm_sgst_payable', 'rcm_igst_payable', 'rcm_cess_payable'] as const;
const CREATED_NAMES = ['Input CGST', 'Input SGST', 'Input IGST', 'Input Cess', 'RCM CGST Payable', 'RCM SGST Payable', 'RCM IGST Payable', 'RCM Cess Payable'];

async function main(): Promise<void> {
  const o = await owner.connect();
  const companyId = (await o.query<{ id: string }>(`SELECT id FROM companies WHERE name = 'Demo Company A'`)).rows[0]?.id;
  const userId = (await o.query<{ id: string }>(`SELECT id FROM users WHERE email = 'demo-accountant-manager@demo.booksERP.test'`)).rows[0]?.id;
  const perCompany = (await o.query<{ name: string; n: string }>(`SELECT c.name, count(d.key) AS n FROM companies c LEFT JOIN accounting_ledger_defaults d ON d.company_id = c.id GROUP BY c.name ORDER BY c.name`)).rows;
  o.release();
  if (!companyId || !userId) throw new Error('Run the demo seed first.');
  report(`every demo company has all ${LEDGER_DEFAULT_KEYS.length} keys mapped (new-company path via the demo seed)`, perCompany.every((r) => Number(r.n) === LEDGER_DEFAULT_KEYS.length), perCompany);

  const client = await app.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const ctx = { client, companyId, actor: { userId } };

    const wipe = async (): Promise<void> => {
      await client.query(`DELETE FROM accounting_ledger_defaults WHERE company_id = $1 AND key = ANY($2::text[])`, [companyId, [...PURCHASE_KEYS]]);
      await client.query(`DELETE FROM ledgers WHERE company_id = $1 AND name = ANY($2::text[])`, [companyId, CREATED_NAMES]);
    };
    const state = async () =>
      (
        await client.query<{ key: string; name: string; group: string; is_system: boolean }>(
          `SELECT d.key, l.name, g.name AS "group", l.is_system FROM accounting_ledger_defaults d
             JOIN ledgers l ON l.id = d.ledger_id JOIN ledger_groups g ON g.id = l.group_id
            WHERE d.company_id = $1 AND d.key = ANY($2::text[]) ORDER BY d.key`,
          [companyId, [...PURCHASE_KEYS]],
        )
      ).rows;
    const ledgerCount = async () => Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM ledgers WHERE company_id = $1`, [companyId])).rows[0]!.n);

    await wipe();
    const before = await ledgerCount();
    const first = await accountingService.resolveLedgerDefaults(ctx, PURCHASE_KEYS);
    const afterFirst = await state();
    const duties = afterFirst.filter((r) => r.group === 'Duties & Taxes');
    report('first call creates the four Input and four RCM Payable ledgers under Duties & Taxes', duties.length === 8 && (await ledgerCount()) === before + 8, duties.map((r) => r.name));
    report('"Purchase" is adopted, not created', first.purchase.name === 'Purchase' && afterFirst.some((r) => r.key === 'purchase' && r.group === 'Purchase Accounts'), first.purchase);
    report('created ledgers are system ledgers', duties.every((r) => r.is_system), duties.map((r) => r.is_system));

    const countAfterFirst = await ledgerCount();
    const second = await accountingService.resolveLedgerDefaults(ctx, PURCHASE_KEYS);
    report('second call creates nothing and returns the same ids', (await ledgerCount()) === countAfterFirst && PURCHASE_KEYS.every((k) => second[k].id === first[k].id), second);

    // New-company path: the registry-driven provisioning.
    await wipe();
    const beforeNew = await ledgerCount();
    await accountingService.provisionCompanyDefaults(client, companyId, { userId });
    const mapped = Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM accounting_ledger_defaults WHERE company_id = $1`, [companyId])).rows[0]!.n);
    report(`provisionCompanyDefaults maps all ${LEDGER_DEFAULT_KEYS.length} keys and creates the eight ledgers`, mapped === LEDGER_DEFAULT_KEYS.length && (await ledgerCount()) === beforeNew + 8, { mapped });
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
