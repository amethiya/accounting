import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { seedBankingDemo } from './seed-banking.js';
import { seedBrands } from './seed-brands.js';
import { seedDemo } from './seed-demo.js';
import { seedExpensesRecurringDemo } from './seed-expenses-recurring.js';
import { seedExpensesDemo } from './seed-expenses.js';
import { seedFollowupsDemo } from './seed-followups.js';
import { seedGst, seedGstInwardDemo, seedGstWorkingDemo } from './seed-gst.js';
import { seedInventoryDemo } from './seed-inventory.js';
import { seedInvitations } from './seed-invitations.js';
import { seedPurchaseDebitNotesDemo } from './seed-purchase-debit-notes.js';
import { seedPurchaseOrdersDemo } from './seed-purchase-orders.js';
import { seedPurchaseDemo } from './seed-purchase.js';
import { seedRbac } from './seed-rbac.js';
import { seedReviewDemo } from './seed-review.js';
import { seedSalesCreditNotesDemo } from './seed-sales-credit-notes.js';
import { seedSalesOrdersDemo } from './seed-sales-orders.js';
import { seedSalesRecurringDemo } from './seed-sales-recurring.js';
import { seedSalesDemo } from './seed-sales.js';
import { env } from '../../config/env.js';
import * as schema from '../schema/index.js';
/**
 * `pnpm db:seed` entry point (HANDOFF §11). Idempotent — safe to run
 * repeatedly; re-running produces the same row counts, never duplicates.
 *
 * Connects with the owner role — `DATABASE_MIGRATION_URL`, falling back to
 * `DATABASE_URL` — rather than the runtime `db/client.ts` connection. Row-
 * level security is FORCE-enabled on the tenant tables (companies, ca_firms,
 * ca_firm_clients, company_memberships — see migration 0001), and the
 * restricted runtime role (`books_app`) only sees/writes rows once an
 * `app.company_id` / `app.partner_id` session variable is set, which only a
 * live request does. A seed script legitimately needs to write across every
 * tenant, so it has to run as the table owner instead.
 */
async function main() {
    const connectionString = env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL;
    const pool = new Pool({ connectionString });
    const db = drizzle(pool, { schema });
    try {
        const rbac = await seedRbac(db);
        console.warn(`rbac: ${rbac.permissions} permissions, ${rbac.roles} roles, ${rbac.rolePermissions} role-permission grants`);
        const demo = await seedDemo(db, pool);
        console.warn(`demo: ${demo.partners} partner, ${demo.caFirms} CA firm, ${demo.companies} companies, ` +
            `${demo.users} users, ${demo.memberships} memberships, ${demo.assignments} role assignments`);
        // T-1307: after the demo partner exists (the partner's brand row needs it), before any demo document.
        const brandSeed = await seedBrands(pool);
        console.warn(`brands: ${brandSeed.brands} brand rows`);
        const reviewSeed = await seedReviewDemo(db, pool);
        console.warn(`review: ${reviewSeed.documents} new demo documents`);
        const inventorySeed = await seedInventoryDemo(db, pool);
        console.warn(`inventory: ${inventorySeed.documents} new demo documents`);
        const salesSeed = await seedSalesDemo(db, pool);
        const salesOrdersSeed = await seedSalesOrdersDemo(db, pool);
        const salesCreditNotesSeed = await seedSalesCreditNotesDemo(db, pool);
        const salesRecurringSeed = await seedSalesRecurringDemo(db, pool);
        console.warn(`sales: ${salesSeed.documents} invoices, ${salesOrdersSeed.documents} orders and challans, ` +
            `${salesCreditNotesSeed.documents} credit notes, ${salesRecurringSeed.documents} recurring profiles`);
        // T-1401 stubs: M6 demo documents arrive with T-1402, T-1404 and T-1405; after the last sales seed.
        const purchaseSeed = await seedPurchaseDemo(db, pool);
        const purchaseOrdersSeed = await seedPurchaseOrdersDemo(db, pool);
        const purchaseDebitNotesSeed = await seedPurchaseDebitNotesDemo(db, pool);
        console.warn(`purchase: ${purchaseSeed.documents} bills, ${purchaseOrdersSeed.documents} orders, ${purchaseDebitNotesSeed.documents} debit notes`);
        // T-1501 stubs: M7 demo expenses arrive with T-1504 and T-1506; after the last purchase seed.
        const expensesSeed = await seedExpensesDemo(db, pool);
        const expensesRecurringSeed = await seedExpensesRecurringDemo(db, pool);
        console.warn(`expenses: ${expensesSeed.documents} expenses, ${expensesRecurringSeed.documents} recurring profiles`);
        // T-1601 stub: M8 demo banking documents arrive with T-1603, T-1604, T-1606 and T-1607; after the last expenses seed.
        const bankingSeed = await seedBankingDemo(db, pool);
        console.warn(`banking: ${bankingSeed.documents} documents`);
        // T-4208: follow-up demo data (self-managed banking, on-account examples, short payment, voided debit note); after every other demo seed.
        const followupsSeed = await seedFollowupsDemo(db, pool);
        console.warn(`follow-ups: ${followupsSeed.documents} documents`);
        // T-1901: platform GST rules and the UQC list (needs the demo super admin).
        const gstSeed = await seedGst(db, pool);
        console.warn(`gst: ${gstSeed.rules} rule rows, ${gstSeed.uqc} UQC codes`);
        // T-1902: a September 2026 GSTR-1 data set on Demo Company A, through the sales services.
        const gstWorking = await seedGstWorkingDemo(db, pool);
        console.warn(`gst working: ${gstWorking.documents} new documents`);
        // T-1906: September 2026 inward bills, an expense and a debit note on Demo Company A for the 2B match.
        const gstInward = await seedGstInwardDemo(db, pool);
        console.warn(`gst inward: ${gstInward.documents} new documents`);
        for (const link of await seedInvitations(pool))
            console.warn(`invitation (dev only): ${link}`);
    }
    finally {
        await pool.end();
    }
}
main()
    .then(() => {
    console.warn('Seed complete.');
    process.exit(0);
})
    .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
});
//# sourceMappingURL=index.js.map