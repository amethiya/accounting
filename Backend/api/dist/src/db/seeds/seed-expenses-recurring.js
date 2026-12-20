import { permissionsForRole } from './permission-matrix.js';
import { userIdOf } from './seed-demo.js';
import { takeAfterCommit, trackRequestClient } from '../../common/after-commit.js';
import * as recurringRepo from '../../modules/expenses/expenses.recurring.repository.js';
import * as recurring from '../../modules/expenses/expenses.recurring.service.js';
import * as masters from '../../modules/masters/masters.service.js';
import * as settings from '../../modules/settings/settings.service.js';
/**
 * T-1506 D9: demo recurring expense profiles, written through service functions in a widened (platform)
 * session on the owner connection, like `seed-sales-recurring.ts`.
 *
 *   - `recurring_expenses` switched on for Company A and Demo Company E (self-managed); Q-EXP-13 A leaves it
 *     off for a new company;
 *   - Company A, "Office rent": monthly on the 5th, paid from the bank ledger, Rent, no GST, owner
 *     demo-business-owner; started two months back, so the first scan creates the missed drafts;
 *   - Company A, "Internet": monthly, payable to "Airtel Business", Telephone & Internet, 18 % eligible,
 *     owner demo-data-entry-operator;
 *   - Company A, "Software subscription": a profile paused by hand (reason `manual`; `owner_no_access`
 *     cannot be reproduced in seed data).
 *
 * Idempotent: each profile is looked up by name and skipped once it exists. The seed generates no expense
 * itself: the worker's start-up scan does (AC 5).
 */
const NAMES = { rent: 'Office rent', internet: 'Internet', software: 'Software subscription' };
function addMonths(date, months) {
    const [y, m, d] = date.split('-').map(Number);
    const index = y * 12 + (m - 1) + months;
    const ty = Math.floor(index / 12);
    const tm = (index % 12) + 1;
    const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
async function inTransaction(pool, work) {
    const client = await pool.connect();
    let result;
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.scope_type', 'platform', true)");
        trackRequestClient(client);
        try {
            result = await work(client);
            await client.query('COMMIT');
        }
        catch (err) {
            await client.query('ROLLBACK');
            takeAfterCommit(client);
            throw err;
        }
        for (const action of takeAfterCommit(client))
            await action();
    }
    finally {
        client.release();
    }
    return result;
}
export async function seedExpensesRecurringDemo(db, pool) {
    const idOf = async (name) => {
        const { rows } = await pool.query('SELECT id FROM companies WHERE name = $1', [name]);
        const id = rows[0]?.id;
        if (!id)
            throw new Error(`Seed expenses recurring: "${name}" was not found; run the demo and expenses seeds first.`);
        return id;
    };
    const companyA = await idOf('Demo Company A');
    const companyE = await idOf('Demo Company E');
    const ownerId = await userIdOf(db, 'business-owner');
    const operatorId = await userIdOf(db, 'data-entry-operator');
    const ctxOf = (client, userId, role) => ({
        client,
        companyId: companyA,
        actor: { userId },
        via: { scopeType: 'company', scopeId: companyA },
        permissions: new Set(permissionsForRole(role)),
    });
    // The feature switch, for both self-managed demo companies.
    for (const companyId of [companyA, companyE]) {
        await inTransaction(pool, async (client) => {
            const sctx = { client, companyId, actor: { userId: ownerId } };
            const view = await settings.getSettings(sctx);
            if (!view.features.find((f) => f.key === 'recurring_expenses')?.enabled) {
                await settings.putFeatures(sctx, { expectedVersion: view.version, features: [{ key: 'recurring_expenses', enabled: true }] });
            }
        });
    }
    const setup = await inTransaction(pool, async (client) => {
        const today = (await client.query(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`)).rows[0].d;
        const bank = await masters.findLedgerByName(client, companyA, 'HDFC Current A/c');
        if (!bank)
            throw new Error('Seed expenses recurring: ledger "HDFC Current A/c" was not found; run the expenses seed first.');
        const category = async (name) => {
            const { rows } = await client.query('SELECT id FROM expense_categories WHERE company_id = $1 AND name = $2', [companyA, name]);
            if (!rows[0])
                throw new Error(`Seed expenses recurring: no expense category "${name}".`);
            return rows[0].id;
        };
        let airtel = (await client.query('SELECT id FROM parties WHERE company_id = $1 AND name = $2', [companyA, 'Airtel Business'])).rows[0]?.id;
        airtel ??= (await masters.createParty(client, companyA, { name: 'Airtel Business', partyType: 'supplier', stateCode: '27', gstin: '27AAACB2100P1Z5', creditDays: 15 }, { userId: ownerId })).id;
        const rate18 = (await client.query(`SELECT id FROM tax_rates WHERE company_id = $1 AND rate = 18 AND status = 'active' ORDER BY created_at LIMIT 1`, [companyA])).rows[0]?.id;
        if (!rate18)
            throw new Error('Seed expenses recurring: no active 18 % tax rate.');
        return { today, bankId: bank.id, airtel, rate18, rent: await category('Rent'), net: await category('Telephone & Internet'), software: await category('Software & IT Subscriptions') };
    });
    let created = 0;
    const { today } = setup;
    const monthStart = `${today.slice(0, 7)}-`;
    const day = (months, d) => `${addMonths(`${monthStart}01`, months).slice(0, 8)}${d}`;
    created += await inTransaction(pool, async (client) => {
        if (await recurringRepo.findIdByName(client, companyA, NAMES.rent))
            return 0;
        await recurring.create(ctxOf(client, ownerId, 'business-owner'), {
            name: NAMES.rent,
            template: { paymentMode: 'paid', paidFromLedgerId: setup.bankId, notes: 'Monthly office rent', lines: [{ categoryId: setup.rent, description: 'Office rent', amount: '45000.00' }] },
            schedule: { unit: 'month', every: 1, dayOfMonth: 5, startDate: day(-2, '05') },
        });
        return 1;
    });
    created += await inTransaction(pool, async (client) => {
        if (await recurringRepo.findIdByName(client, companyA, NAMES.internet))
            return 0;
        await recurring.create(ctxOf(client, operatorId, 'data-entry-operator'), {
            name: NAMES.internet,
            template: {
                paymentMode: 'payable',
                partyId: setup.airtel,
                dueInDays: 15,
                notes: 'Broadband and leased line',
                lines: [{ categoryId: setup.net, description: 'Internet charges', amount: '5900.00', taxRateId: setup.rate18, itcEligibility: 'eligible' }],
            },
            schedule: { unit: 'month', every: 1, startDate: day(1, '01') },
        });
        return 1;
    });
    created += await inTransaction(pool, async (client) => {
        if (await recurringRepo.findIdByName(client, companyA, NAMES.software))
            return 0;
        const ctx = ctxOf(client, ownerId, 'business-owner');
        const view = await recurring.create(ctx, {
            name: NAMES.software,
            template: { paymentMode: 'paid', paidFromLedgerId: setup.bankId, notes: 'Accounting software subscription', lines: [{ categoryId: setup.software, description: 'Software subscription', amount: '1200.00' }] },
            schedule: { unit: 'month', every: 1, startDate: day(1, '10') },
        });
        await recurring.pause(ctx, view.id, view.version);
        return 1;
    });
    return { documents: created };
}
//# sourceMappingURL=seed-expenses-recurring.js.map