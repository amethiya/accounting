import { randomBytes } from 'node:crypto';
import pg from 'pg';

import { addDays, Client, firstDay, gstinOf, money, randomFrom, today, type Json } from './sample-client.js';
import { SAMPLE_COMPANIES, SAMPLE_FIRM, type SampleCompany, type SampleCustomer } from './sample-companies.js';
import { SAMPLE_FACTS } from './sample-feature-facts.js';
import { addFeatureData, Steps, waitFor } from './sample-features.js';
import { addAdminData, addFirmData, type FirmClient } from './sample-firm.js';
import { env } from '../config/env.js';
import { hashPassword } from '../lib/password.js';

/**
 * Made-up companies for trying the app out, and one test sign-in for each portal. How to use it: docs/deploy.md
 *
 *   SAMPLE_PASSWORD=... sample-data.ts name@example.com
 *
 * makes `name@` (admin portal), `name.accountant@` and `name.customer@`, all with that password. Unlike `db:seed` it has no
 * password of its own, because this repository is public.
 *
 * The records are entered through the app's own requests, as the accountant, so the books balance like real ones. Running it
 * again adds only what is missing, and sets the password again.
 */
const PARTNER = { name: 'Sample data', slug: 'sample-data' };
/** Stands in the legal name until a company is complete. A run that was cut off leaves it there, and the next run starts that company over. */
const UNFINISHED = 'Sample data, not finished';
/** Also how a later run recognises the accounts it may change. */
const PEOPLE = { admin: 'Test Admin', accountant: 'Test Accountant', customer: 'Test Customer' };
/** People of the sample firm, so that tasks and clients can be shared out. */
const STAFF = [['Neha Kulkarni', 'ca-manager'], ['Arjun Nair', 'ca-staff'], ['Fatima Sheikh', 'article-intern']] as const;

async function fillCompany(client: Client, companyId: string, spec: SampleCompany, seed: number): Promise<number> {
  const get = (path: string) => client.send(companyId, 'GET', path);
  const post = (path: string, body: object = {}) => client.send(companyId, 'POST', path, body);
  const put = (path: string, body: object) => client.send(companyId, 'PUT', path, body);
  const now = today();
  const start = firstDay(now);
  const random = randomFrom(seed);
  const between = (low: number, high: number) => low + random() * (high - low);

  const profile = {
    name: spec.name,
    gstin: gstinOf(spec.state, spec.pan),
    pan: spec.pan,
    addressLine1: spec.address,
    city: spec.city,
    stateCode: spec.state,
    pincode: spec.pincode,
    phone: spec.phone,
    email: spec.email,
    financialYearStartMonth: 4,
    entityType: spec.entityType,
  };
  await put(`/companies/${companyId}/profile`, { ...profile, legalName: UNFINISHED });
  await put('/accounting/settings/books-start', { booksStartDate: start });
  const { version } = await get('/settings');
  await put('/settings/features', { expectedVersion: version, features: ['sales_orders', 'purchase_orders', 'multi_godown'].map((key) => ({ key, enabled: true })) });

  // ---- masters
  const rates: Json[] = (await get('/masters/tax-rates?pageSize=100')).data;
  const rateId = (rate: number): string => rates.find((r) => Number(r.rate) === rate).id;
  const groups: Json[] = (await get('/masters/ledger-groups?pageSize=100')).data;
  const ledgers: Json[] = (await get('/masters/ledgers?pageSize=100')).data;
  const categories: Json[] = (await get('/masters/expense-categories?pageSize=100')).data;
  const cash: string = ledgers.find((l) => l.name === 'Cash').id;
  const category = (name: string): string => categories.find((c) => c.name === name).id;
  const capital = await post('/masters/ledgers', { name: "Owner's Capital", groupId: groups.find((g) => g.name === 'Capital Account').id });
  const bank: string = (await post('/masters/bank-accounts', { name: spec.bank.name, bankName: spec.bank.name, accountNumber: spec.bank.number, ifsc: spec.bank.ifsc })).ledgerId;
  const mainGodown: string = (await get('/inventory/godowns')).data.find((g: Json) => g.isDefault).id;
  const secondGodown: string = (await post('/inventory/godowns', { name: spec.secondGodown })).id;

  const partyBody = (p: SampleCompany['suppliers'][number], partyType: string) => ({
    name: p.name, partyType, stateCode: p.state, city: p.city, pincode: p.pincode, creditDays: p.creditDays,
    ...(p.pan ? { pan: p.pan, gstin: gstinOf(p.state, p.pan) } : {}),
  });
  const suppliers: string[] = [];
  for (const s of spec.suppliers) suppliers.push((await post('/masters/parties', partyBody(s, 'supplier'))).id);
  type Customer = SampleCustomer & { id: string };
  const customers: Customer[] = [];
  for (const c of spec.customers) customers.push({ ...c, id: (await post('/masters/parties', partyBody(c, 'customer'))).id });
  const items: Array<SampleCompany['items'][number] & { id: string; stock: number }> = [];
  for (const i of spec.items) {
    const made = await post('/masters/items', {
      name: i.name, code: i.code, itemType: 'goods', unit: i.unit, hsnCode: i.hsn, taxRateId: rateId(i.gst),
      purchaseRate: money(i.buy), saleRate: money(i.sell), reorderLevel: String(Math.round(i.monthly / 4)),
    });
    items.push({ ...i, id: made.id, stock: 0 });
  }

  // ---- daily work, in the order of the calendar
  let entries = 0;
  const calendar = new Map<string, Array<(date: string) => Promise<void>>>();
  const on = (date: string, work: (date: string) => Promise<void>): void => {
    if (date <= now) calendar.set(date, [...(calendar.get(date) ?? []), work]);
  };
  const posted = async (path: string, body: object): Promise<Json> => {
    entries += 1;
    return (await post(path, { ...body, post: true, confirmed: true })).document;
  };
  type Item = (typeof items)[number];
  const line = (item: Item, quantity: number, rate: number) => ({ itemId: item.id, quantity: String(quantity), rate: money(rate), taxRateId: rateId(item.gst) });

  const buy = (supplier: number, growth: number, billNumber: string) => async (date: string) => {
    const wanted = items.filter((i) => i.supplier === supplier).map((i) => ({ item: i, quantity: Math.ceil(i.monthly * growth * 1.3 - i.stock) })).filter((w) => w.quantity > 0);
    if (wanted.length === 0) return;
    const bill = await posted('/purchase/bills', {
      supplierId: suppliers[supplier], date, supplierBillNumber: billNumber, supplierBillDate: date, lines: wanted.map((w) => line(w.item, w.quantity, w.item.buy)),
    });
    for (const w of wanted) w.item.stock += w.quantity;
    on(addDays(date, (spec.suppliers[supplier]?.creditDays ?? 30) - 2), async (day) => {
      await posted('/banking/payments', {
        date: day, cashBankLedgerId: bank, counterparty: { kind: 'party', partyId: suppliers[supplier] }, amount: bill.grandTotal, instrument: 'bank_transfer',
        narration: `Bill ${billNumber}`, allocations: [{ targetType: 'purchase_bill', targetId: bill.id, amount: bill.grandTotal }],
      });
    });
  };

  const sell = (customer: Customer, growth: number) => async (date: string) => {
    const share = customer.pays === 'counter' ? 0.03 : 0.2;
    const first = Math.floor(random() * items.length);
    const lines = [0, 1, 2]
      .map((n) => items[(first + n * 2) % items.length]!)
      .filter((item, n, all) => all.indexOf(item) === n)
      .map((item) => ({ item, quantity: Math.min(item.stock, Math.max(1, Math.round(item.monthly * growth * share * between(0.8, 1.5)))) }))
      .filter((l) => l.quantity > 0);
    if (lines.length === 0) return;
    const invoice = await posted('/sales/invoices', {
      customerId: customer.id, date, dueDate: addDays(date, customer.creditDays), lines: lines.map((l) => line(l.item, l.quantity, l.item.sell)),
    });
    for (const l of lines) l.item.stock -= l.quantity;
    const wait = customer.pays === 'counter' ? 0 : customer.creditDays + (customer.pays === 'late' ? 48 : Math.round(between(-6, 4)));
    const receive = async (day: string): Promise<void> => {
      const inCash = customer.pays === 'counter' && random() < 0.5;
      await posted('/banking/receipts', {
        date: day, cashBankLedgerId: inCash ? cash : bank, counterparty: { kind: 'party', partyId: customer.id }, amount: invoice.grandTotal,
        instrument: inCash ? 'cash' : customer.pays === 'counter' ? 'upi' : 'bank_transfer',
        allocations: [{ targetType: 'sales_invoice', targetId: invoice.id, amount: invoice.grandTotal }],
      });
    };
    if (wait === 0) await receive(date);
    else on(addDays(date, wait), receive);
  };

  const spend = (name: string, amount: number, vendor: string, gst?: number, paidFrom = bank) => async (date: string) => {
    await posted('/expenses', {
      date, paymentMode: 'paid', paidFromLedgerId: paidFrom, vendorName: vendor,
      lines: [{ categoryId: category(name), amount: money(amount), ...(gst ? { taxRateId: rateId(gst) } : {}) }],
    });
  };

  on(start, async (date) => {
    await posted('/banking/receipts', {
      date, cashBankLedgerId: bank, counterparty: { kind: 'ledger', ledgerId: capital.id }, amount: money(spec.capital), instrument: 'bank_transfer', narration: 'Capital brought in',
    });
  });
  for (let month = 0; ; month += 1) {
    const first = new Date(`${start}T00:00:00Z`);
    first.setUTCMonth(first.getUTCMonth() + month);
    const day = (n: number): string => addDays(first.toISOString().slice(0, 10), n - 1);
    if (day(1) > now) break;
    // Business grows a little every month, with a peak before Diwali.
    const growth = 1 + month * 0.03 + ([9, 10].includes(first.getUTCMonth()) ? 0.25 : 0);
    on(day(2), async (date) => {
      await posted('/banking/contras', { date, fromLedgerId: bank, toLedgerId: cash, amount: '10000.00', instrument: 'cash', narration: 'Cash for small expenses' });
    });
    spec.suppliers.forEach((_, s) => on(day(2 + s), buy(s, growth, `${['A', 'B', 'C'][s]}/${1041 + month * 13 + s}`)));
    on(day(5), spend('Rent', spec.rent, 'Building owner'));
    on(day(9), spend('Telephone & Internet', 1_499, 'Internet provider', 18));
    on(day(12), spend('Electricity & Water', spec.electricity * between(0.85, 1.2), 'Electricity board'));
    on(day(20), spend('Freight & Transport (Outward)', between(4_000, 7_500), 'Local transporter', undefined, cash));
    on(day(28), spend('Salaries & Wages', spec.salaries, 'Staff salaries'));
    for (let n = 0; n < spec.invoicesPerMonth; n += 1) {
      on(day(6 + Math.floor((n * 22) / spec.invoicesPerMonth)), sell(customers[(n + month) % customers.length]!, growth));
    }
  }
  for (let date = start; date <= now; date = addDays(date, 1)) {
    for (const work of calendar.get(date) ?? []) await work(date);
  }

  // ---- one of everything else, and work left open for the accountant to finish
  const [a, b, c] = items as [Item, Item, Item];
  const lastInvoice = (await get('/sales/invoices?status=posted&pageSize=10')).data.at(-1);
  const lastBill = (await get('/purchase/bills?status=posted&pageSize=10')).data.at(-1);
  for (const [source, note, reason] of [[`/sales/invoices/${lastInvoice.id}/credit-note`, 'sales/credit-notes', 'Damaged in transport'], [`/purchase/bills/${lastBill.id}/debit-note`, 'purchase/debit-notes', 'Wrong goods received']] as const) {
    const { document } = await post(source, { kind: 'return', reason });
    const changed = await put(`/${note}/${document.id}`, { expectedVersion: document.version, date: now, kind: 'return', reason, lines: [{ sourceLineId: document.lines[0].source.lineId, quantity: '1' }] });
    await post(`/${note}/${document.id}/post`, { expectedVersion: changed.document.version, confirmed: true });
    entries += 1;
  }
  await post('/inventory/transfers', { date: now, fromGodownId: mainGodown, toGodownId: secondGodown, narration: 'Stock for the second location', lines: [a, b].map((i) => ({ itemId: i.id, quantity: String(Math.max(1, Math.floor(i.stock / 4))) })), post: true });
  await post('/inventory/adjustments', { date: now, narration: 'Found broken while counting', lines: [{ itemId: c.id, godownId: mainGodown, direction: 'out', quantity: '1', reason: 'damage' }], post: true });
  const [regular, , outside] = customers as [Customer, Customer, Customer];
  await post('/sales/quotations', { date: now, customerId: outside.id, validUntil: addDays(now, 15), lines: [line(a, 20, a.sell), line(b, 10, b.sell)], issue: true });
  await post('/sales/orders', { date: now, customerId: regular.id, lines: [line(b, 5, b.sell)], issue: true });
  await post('/purchase/orders', { date: now, supplierId: suppliers[0], expectedDate: addDays(now, 7), lines: [line(items.find((i) => i.supplier === 0)!, 50, items.find((i) => i.supplier === 0)!.buy)], issue: true });
  await post('/sales/invoices', { date: now, customerId: regular.id, notes: 'Not finished yet: check it and post it.', lines: [line(a, 5, a.sell)] });

  await put(`/companies/${companyId}/profile`, { ...profile, legalName: spec.legalName });
  return entries + 6;
}

async function one<T extends pg.QueryResultRow>(pool: pg.Pool, text: string, values: unknown[]): Promise<T | undefined> {
  return (await pool.query<T>(text, values)).rows[0];
}

/** A test account with the given password. An account that was made for anything else is never touched. */
async function ensurePerson(pool: pg.Pool, email: string, fullName: string, passwordHash: string): Promise<string> {
  const known = await one<{ id: string; full_name: string }>(pool, 'SELECT id, full_name FROM users WHERE lower(email) = $1', [email]);
  if (known && known.full_name !== fullName) throw new Error(`${email} is already used in this app for something else. Choose another address.`);
  if (known) {
    await pool.query('UPDATE users SET password_hash = $2, password_expires_at = NULL, failed_login_count = 0, locked_until = NULL WHERE id = $1', [known.id, passwordHash]);
    return known.id;
  }
  const made = await one<{ id: string }>(pool, `INSERT INTO users (email, full_name, status, password_hash) VALUES ($1, $2, 'active', $3) RETURNING id`, [email, fullName, passwordHash]);
  return made!.id;
}

async function ensureRole(pool: pg.Pool, userId: string, slug: string, scopeType: string, scopeId: string | null): Promise<void> {
  const role = await one<{ id: string }>(pool, 'SELECT id FROM roles WHERE slug = $1 AND partner_id IS NULL', [slug]);
  if (!role) throw new Error('The roles are missing. Has the app been started on this server?');
  await pool.query(
    `INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id) SELECT $1, $2, $3, $4
     WHERE NOT EXISTS (SELECT 1 FROM user_role_assignments WHERE user_id = $1 AND role_id = $2 AND scope_type = $3 AND scope_id IS NOT DISTINCT FROM $4)`,
    [userId, role.id, scopeType, scopeId],
  );
}

/**
 * Runs before 2026-12-28 wrote every sample GSTIN with a made-up last character `5`, which the GST screens rightly refuse.
 * Each GSTIN is built from a sample PAN, so the old value can only be sample data: put the right check digit everywhere it was
 * written, posted documents included, so GSTR-1 can be exported.
 */
async function repairGstins(pool: pg.Pool): Promise<void> {
  const pairs = new Map<string, string>();
  for (const spec of SAMPLE_COMPANIES) {
    for (const p of [spec, ...spec.suppliers, ...spec.customers]) {
      if (!p.pan) continue;
      const old = `${p.state}${p.pan}1Z5`;
      const right = gstinOf(p.state, p.pan);
      if (old !== right) pairs.set(old, right);
    }
  }
  if (pairs.size === 0) return;
  const { rows: columns } = await pool.query<{ table_name: string; column_name: string; has_status: boolean }>(
    `SELECT c.table_name, c.column_name,
            EXISTS (SELECT 1 FROM information_schema.columns s WHERE s.table_schema = 'public' AND s.table_name = c.table_name AND s.column_name = 'status') AS has_status
     FROM information_schema.columns c
     JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public' AND c.column_name ILIKE '%gstin%' AND c.data_type IN ('text', 'character varying')
       AND c.table_name NOT LIKE 'gst\\_2b%'`, // A read GSTR-2B file is never edited, and must keep the number that is on the posted bill.
  );
  const olds = [...pairs.keys()];
  const rights = olds.map((old) => pairs.get(old)!);
  let changed = 0;
  // One connection for the whole transaction: the pool would drop its connection, and the transaction, at the first error.
  const db = await pool.connect();
  await db.query('BEGIN');
  try {
    for (const { table_name: table, column_name: column, has_status: hasStatus } of columns) {
      const update = (onlyDrafts: boolean) =>
        db.query(
          `UPDATE public.${pg.escapeIdentifier(table)} AS t SET ${pg.escapeIdentifier(column)} = m.right_value
           FROM unnest($1::text[], $2::text[]) AS m(old_value, right_value)
           WHERE t.${pg.escapeIdentifier(column)} = m.old_value${onlyDrafts ? " AND t.status::text = 'draft'" : ''}`,
          [olds, rights],
        );
      // Posted documents are guarded by the database and are never edited: only their drafts are corrected.
      await db.query('SAVEPOINT gstin');
      try {
        changed += (await update(false)).rowCount ?? 0;
      } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT gstin');
        if (!hasStatus) throw error;
        changed += (await update(true)).rowCount ?? 0;
      }
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
  if (changed > 0) console.warn(`Corrected ${changed} GSTINs of the sample companies. Documents posted before keep the old one.`);
}

async function main(): Promise<void> {
  const [, name, domain] = /^([^@\s]+)@([^@\s]+\.[^@\s]+)$/.exec(process.argv[2]?.trim().toLowerCase() ?? '') ?? [];
  const password = process.env['SAMPLE_PASSWORD'];
  if (!name || !domain) throw new Error('Add an email address after the command, for example name@example.com');
  if (!password || password.length < 8) throw new Error('Choose a password of at least 8 characters.');
  const emails = { admin: `${name}@${domain}`, accountant: `${name}.accountant@${domain}`, customer: `${name}.customer@${domain}` };

  const owner = new pg.Pool({ connectionString: env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL, max: 1 });
  // This run's own copy of the app, which nobody else can reach: without the limit on requests per minute, and quiet.
  env.RATE_LIMIT_MAX = 1_000_000;
  env.API_LOG_LEVEL = 'error';
  const { buildApp } = await import('../app.js');
  const app = buildApp();
  await app.ready();

  // ---- the firm and the sign-ins
  await owner.query('INSERT INTO partners (name, slug) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING', [PARTNER.name, PARTNER.slug]);
  const partner = await one<{ id: string }>(owner, 'SELECT id FROM partners WHERE slug = $1', [PARTNER.slug]);
  const firm = (await one<{ id: string }>(owner, 'SELECT id FROM ca_firms WHERE partner_id = $1', [partner?.id]))
    ?? (await one<{ id: string }>(owner, 'INSERT INTO ca_firms (name, partner_id) VALUES ($1, $2) RETURNING id', [SAMPLE_FIRM, partner?.id]));
  if (!firm) throw new Error('The sample firm could not be made.');

  const passwordHash = await hashPassword(password);
  await ensureRole(owner, await ensurePerson(owner, emails.admin, PEOPLE.admin, passwordHash), 'super-admin', 'platform', null);
  const accountantId = await ensurePerson(owner, emails.accountant, PEOPLE.accountant, passwordHash);
  await ensureRole(owner, accountantId, 'ca-owner', 'ca_firm', firm.id);

  // ---- the companies
  const client = new Client(app, emails.accountant, password);
  const scope = `ca_firm:${firm.id}`;
  const companyIds: string[] = [];
  for (const [index, spec] of SAMPLE_COMPANIES.entries()) {
    const { rows } = await owner.query<{ id: string; legal_name: string; engagement: string }>(
      `SELECT c.id, c.legal_name, e.id AS engagement FROM companies c JOIN ca_firm_clients e ON e.company_id = c.id AND e.status = 'active' WHERE e.ca_firm_id = $1 AND c.name = $2`,
      [firm.id, spec.name],
    );
    for (const left of rows.filter((c) => c.legal_name === UNFINISHED)) await client.send(scope, 'POST', `/ca-firms/${firm.id}/clients/${left.engagement}/end`, {});
    const done = rows.find((c) => c.legal_name !== UNFINISHED);
    if (done) {
      console.warn(`${spec.name}: already there.`);
      companyIds.push(done.id);
      continue;
    }
    console.warn(`${spec.name}: adding records, about half a minute...`);
    const { companyId } = await client.send(scope, 'POST', `/ca-firms/${firm.id}/clients`, { name: spec.name, legalName: UNFINISHED, stateCode: spec.state });
    console.warn(`${spec.name}: ${await fillCompany(client, companyId, spec, index + 1)} records.`);
    companyIds.push(companyId);
  }

  await repairGstins(owner);

  // The customer gets a login the way an accountant gives one, and then the chosen password.
  if (!(await one(owner, 'SELECT id FROM users WHERE lower(email) = $1', [emails.customer]))) {
    await client.send(scope, 'POST', `/practice/portal/customers/${companyIds[0]}/logins`, { fullName: PEOPLE.customer, loginId: emails.customer, access: 'simple' });
  }
  await ensurePerson(owner, emails.customer, PEOPLE.customer, passwordHash);

  // ---- something in every feature. People nobody signs in as get a password that is thrown away.
  const spare = randomBytes(24).toString('base64url');
  const spareHash = await hashPassword(spare);
  const staffIds: string[] = [];
  for (const [n, [fullName, role]] of STAFF.entries()) {
    const id = await ensurePerson(owner, `staff${n + 1}@sample-accountants.example.com`, fullName, spareHash);
    await ensureRole(owner, id, role, 'ca_firm', firm.id);
    staffIds.push(id);
  }
  const steps = new Steps();
  const clients: FirmClient[] = [];
  for (const [index, spec] of SAMPLE_COMPANIES.entries()) {
    const id = companyIds[index]!;
    const facts = SAMPLE_FACTS[spec.name]!;
    const [bossEmail, customerEmail] = [spec.email.replace('accounts@', 'owner@'), spec.email];
    await ensureRole(owner, await ensurePerson(owner, bossEmail, facts.owner, spareHash), 'business-owner', 'company', id);
    let customer = new Client(app, emails.customer, password);
    if (index > 0) {
      if (!(await one(owner, 'SELECT id FROM users WHERE lower(email) = $1', [customerEmail]))) {
        await client.send(scope, 'POST', `/practice/portal/customers/${id}/logins`, { fullName: facts.clerk, loginId: customerEmail, access: 'simple' });
      }
      await ensurePerson(owner, customerEmail, facts.clerk, spareHash);
      customer = new Client(app, customerEmail, spare);
    }
    clients.push({ id, spec, facts, customer, owner: new Client(app, bossEmail, spare) });
  }
  for (const { id, spec, facts } of clients) {
    console.warn(`${spec.name}: filling every feature, about a quarter of a minute...`);
    await addFeatureData(client, id, spec, facts, steps, password);
  }
  // The app tells people about papers, questions and approvals through this.
  const { startNotificationsWorker } = await import('../jobs/workers/notifications.worker.js');
  const { notificationsQueue } = await import('../jobs/queues.js');
  const notifications = startNotificationsWorker();
  console.warn('The accountant\'s own screens and the admin portal...');
  await addFirmData(client, firm.id, clients, accountantId, staffIds, steps);
  await addAdminData(new Client(app, emails.admin, password), clients, steps);
  if (steps.added > 0) await notificationsQueue.add('due_scan', { kind: 'due_scan' });
  await waitFor(async () => {
    const { waiting = 0, active = 0 } = await notificationsQueue.getJobCounts('waiting', 'active');
    return waiting + active === 0;
  }).catch(() => undefined);
  await notifications.close();
  await owner.end();
  console.warn(`Features filled in this run: ${steps.added}.`);
  for (const line of steps.refused) console.warn(`Left out: ${line}`);

  console.warn(`
Ready. All three use the password you typed.

  Admin portal       ${emails.admin}
  Accountant portal  ${emails.accountant}
  Customer portal    ${emails.customer}   (sees ${SAMPLE_COMPANIES[0]!.name})

Accountants and customers sign in at the same address: ${env.WEB_APP_URL}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
