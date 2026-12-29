import { WEBSITE_LEAD_CONSENT_VERSION } from '@books/shared';

import { addDays, gstinOf, money, pdf, today, type Client, type Json } from './sample-client.js';
import type { SampleCompany } from './sample-companies.js';
import type { SampleFacts } from './sample-feature-facts.js';
import { rowsOf, type Steps } from './sample-features.js';

/** One sample company, with the people of its own who use the app. */
export interface FirmClient {
  id: string;
  spec: SampleCompany;
  facts: SampleFacts;
  /** The boss of the company, who approves figures and enters bills that wait for the accountant. */
  owner: Client;
  /** The customer login, which sends papers. */
  customer: Client;
}

const monthsBack = (back: number): string => {
  const [year, month] = today().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7);
};
const paper = (name: string, lines: string[]) => ({ name, type: 'application/pdf', data: pdf(['SAMPLE PAPER - NOT REAL', ...lines]) });

/** What passes between the accounting firm and its clients: papers, questions, bills to check, figures to approve, tasks and fees. */
export async function addFirmData(accountant: Client, firmId: string, clients: FirmClient[], ownerId: string, staffIds: string[], steps: Steps): Promise<void> {
  const firm = `ca_firm:${firmId}`;
  const now = today();
  const get = (path: string) => accountant.send(firm, 'GET', path);
  const post = (path: string, body: object = {}) => accountant.send(firm, 'POST', path, body);
  const put = (path: string, body: object) => accountant.send(firm, 'PUT', path, body);
  const ids = clients.map((c) => c.id);

  await steps.run('Firm, staff of each client', async () => rowsOf(await get(`/ca-firms/${firmId}/clients`)).some((c) => c.staff.length > 0), async () => {
    for (const c of rowsOf(await get(`/ca-firms/${firmId}/clients`))) {
      const n = ids.indexOf(c.companyId);
      await put(`/ca-firms/${firmId}/clients/${c.id}/staff`, { userIds: [ownerId, staffIds[0], ...(n < 2 ? [staffIds[1]] : []), ...(n > 0 ? [staffIds[2]] : [])] });
    }
  });
  await steps.run('Firm, own role', async () => rowsOf(await get(`/ca-firms/${firmId}/roles`)).some((r) => r.name === 'GST return checker'), () => post(`/ca-firms/${firmId}/roles`, { name: 'GST return checker', description: 'Looks at the books and prepares GST returns', permissionKeys: ['accounting.view', 'sales.view', 'purchase.view', 'gst.view', 'gst.create', 'gst.edit'] }));
  await steps.run('Firm, monthly papers', async () => (await get('/practice/portal/month-list')).enabled === true, async () => {
    await put('/practice/portal/month-list', { enabled: true, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 7, startMonth: monthsBack(3) });
    await put('/practice/portal/customers/size', { companyIds: [ids[0]], size: 'small' });
    await put('/practice/portal/customers/size', { companyIds: [ids[1]], size: 'medium' });
    await put('/practice/portal/customers/size', { companyIds: [ids[2]], size: 'large' });
  });
  await steps.run('Firm, fees', async () => rowsOf(await get(`/practice/fees?month=${now.slice(0, 7)}`)).some((f) => f.fee), async () => {
    for (const [n, id] of ids.entries()) await put('/practice/fees', { clients: [{ companyId: id, version: 0 }], amount: money([3_500, 4_500, 8_000][n]!), frequency: n === 2 ? 'quarterly' : 'monthly', startMonth: monthsBack(6), endMonth: null, description: ['Accounts and GST returns', 'Accounts, GST and stock', 'Accounts, GST, TDS and payroll'][n] });
  });
  await steps.run('Firm, tasks', async () => rowsOf(await get('/practice/tasks')).length > 0, async () => {
    const plan: Array<{ title: string; company?: number; who?: number; due: number; priority: string; status?: string; steps?: string[]; comment?: string }> = [
      { title: 'File GSTR-1 for last month', company: 0, who: 0, due: 0, priority: 'high', status: 'in_progress', steps: ['Check sales bills', 'Check customer GST numbers', 'Upload the return'], comment: 'Two bills had no place of supply. Corrected.' },
      { title: 'Match purchases with GSTR-2B', company: 1, who: 1, due: 3, priority: 'normal', steps: ['Upload the file', 'Match', 'Write to suppliers about missing bills'] },
      { title: 'Deposit TDS of the month', company: 2, who: 0, due: 5, priority: 'high' },
      { title: 'Collect loan papers for the audit', company: 2, who: 2, due: 12, priority: 'low', comment: 'The bank will send the letter by Friday.' },
      { title: 'Check the stock count of the godown', company: 1, who: 2, due: 8, priority: 'normal' },
      { title: 'Call about late payments', company: 0, who: 1, due: 1, priority: 'normal' },
      { title: 'Reconcile the bank for last month', company: 0, who: 1, due: 0, priority: 'normal', status: 'done' },
      { title: 'Prepare payroll of last month', company: 2, who: 0, due: 0, priority: 'normal', status: 'done' },
      { title: 'Renew the digital signature of the firm', due: 20, priority: 'low' },
    ];
    for (const t of plan) {
      let task = await post('/practice/tasks', { title: t.title, priority: t.priority, dueOn: addDays(now, t.due), ...(t.company === undefined ? {} : { companyId: ids[t.company] }), ...(t.who === undefined ? {} : { assigneeId: staffIds[t.who] }) });
      for (const [n, title] of (t.steps ?? []).entries()) {
        const made = await post(`/practice/tasks/${task.id}/steps`, { title });
        const step = made.step ?? made.steps?.at(-1) ?? made;
        if (n === 0 && step?.id) await put(`/practice/tasks/${task.id}/steps/${step.id}`, { done: true });
      }
      if (t.comment) await post(`/practice/tasks/${task.id}/comments`, { body: t.comment });
      task = await get(`/practice/tasks/${task.id}`);
      if (t.status) await put(`/practice/tasks/${task.id}`, { status: t.status, expectedVersion: task.version });
    }
  });
  await steps.run('Firm, repeating tasks', async () => rowsOf(await get('/practice/tasks/rules')).length > 0, async () => {
    await post('/practice/tasks/rules', { title: 'File GSTR-3B', priority: 'high', frequency: 'monthly', dueDay: 20, dueMonthOffset: 1, leadDays: 10, appliesTo: 'gst', assignTo: 'client_staff' });
    await post('/practice/tasks/rules', { title: 'Send the TDS return', priority: 'normal', frequency: 'quarterly', dueDay: 28, dueMonthOffset: 1, leadDays: 15, appliesTo: 'selected', companyIds: [ids[2]], assignTo: 'person', assigneeId: staffIds[0] });
  });

  for (const c of clients) {
    const name = c.spec.name;
    const inBooks = (method: 'GET' | 'POST' | 'PUT', path: string, body?: object) => accountant.send(c.id, method, path, body);
    const asOwner = (method: 'GET' | 'POST' | 'PUT', path: string, body?: object) => c.owner.send(c.id, method, path, body);

    await steps.run(`${name}, papers from the customer`, async () => rowsOf(await inBooks('GET', '/portal/uploads')).length > 0, async () => {
      // The firm's own list would ask only from the month the company joined.
      await inBooks('PUT', '/portal/month-list', { mode: 'own', kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 7, startMonth: monthsBack(3) });
      const send = (kind: string, back: number, files: Array<ReturnType<typeof paper>>, note?: string) => c.customer.upload(c.id, '/portal/uploads', files, { kind, period: monthsBack(back), ...(note ? { note } : {}) });
      const supplier = c.spec.suppliers[0]!.name;
      await send('purchase_bill', 1, [paper('purchase-bill-1.pdf', [supplier, `Bill to ${name}`, `Month ${monthsBack(1)}`, 'Amount Rs 41,300']), paper('purchase-bill-2.pdf', [c.spec.suppliers[1]!.name, `Bill to ${name}`, 'Amount Rs 18,760'])], 'All purchase bills of the month');
      await send('sales_bill', 1, [paper('counter-sales-register.pdf', [name, 'Counter sales register', monthsBack(1)])]);
      await send('bank_statement', 2, [paper('bank-statement.pdf', [c.spec.bank.name, name, `Statement for ${monthsBack(2)}`])]);
      await send('expense', 0, [paper('electricity-bill.pdf', ['Electricity bill', name, `Rs ${c.spec.electricity}`])], 'Please enter this month');
      const sent = rowsOf(await inBooks('GET', '/portal/uploads?pageSize=50'));
      const find = (file: string): string[] => sent.filter((u) => u.fileName === file).map((u) => u.id);
      await inBooks('POST', '/portal/uploads/status', { status: 'done', ids: find('bank-statement.pdf') });
      await inBooks('POST', '/portal/uploads/status', { status: 'resend', ids: find('purchase-bill-2.pdf'), reason: 'The second page is missing. Please send it again.' });
      await c.customer.send(c.id, 'POST', '/portal/months/mark', { state: 'all', period: monthsBack(1), kind: 'sales_bill' });
    });
    await steps.run(`${name}, questions`, async () => rowsOf(await inBooks('GET', '/client-requests')).length > 0, async () => {
      const made: Json[] = [];
      for (const [n, q] of c.facts.questions.entries()) made.push((await inBooks('POST', '/client-requests', { ...q, dueOn: addDays(now, 4 + n * 3), priority: n === 0 ? 'high' : 'normal' })).request);
      await asOwner('POST', `/client-requests/${made[1].id}/messages`, { body: 'I will check with the shop and tell you tomorrow.' });
      await accountant.send(c.id, 'POST', `/client-requests/${made[1].id}/messages`, { body: 'Ask again on Monday if there is no answer.', visibility: 'internal' });
      const closed = (await inBooks('POST', '/client-requests', { kind: 'document', title: 'Bank statement of last month', body: 'Please send it as a PDF.', dueOn: addDays(now, 2) })).request;
      const replied = (await asOwner('POST', `/client-requests/${closed.id}/messages`, { body: 'Sent under Papers.' })).request;
      await inBooks('POST', `/client-requests/${closed.id}/resolve`, { note: 'Received, thank you.', expectedVersion: replied.version });
      await c.customer.send(c.id, 'POST', '/client-requests', { kind: 'question', title: 'Can I pay a supplier in cash?', body: 'He wants 15,000 in cash for one bill. Is that all right?' });
    });
    await steps.run(`${name}, bills waiting for approval`, async () => rowsOf(await inBooks('GET', '/review/items')).length > 0, async () => {
      const parties = rowsOf(await inBooks('GET', '/masters/parties?pageSize=100'));
      const items = rowsOf(await inBooks('GET', '/masters/items?pageSize=100'));
      const party = (n: string): string => parties.find((p) => p.name === n).id;
      const line = (n: number, quantity: number) => {
        const item = items.find((i) => i.code === c.spec.items[n]!.code);
        return { itemId: item.id, quantity: String(quantity), rate: item.saleRate, taxRateId: item.taxRateId };
      };
      const submitted: Json[] = [];
      const submit = async (documentType: string, made: Json): Promise<void> => {
        const document = made.document ?? made;
        submitted.push((await asOwner('POST', '/review/submissions', { documentType, documentId: document.id, documentVersion: document.version })).item);
      };
      for (const [n, customer] of c.spec.customers.slice(0, 3).entries()) {
        await submit('sales_invoice', await asOwner('POST', '/sales/invoices', { customerId: party(customer.name), date: addDays(now, -n), dueDate: addDays(now, 30 - n), lines: [line(n, 2 + n)] }));
      }
      const [supplier] = c.spec.suppliers;
      const bought = items.find((i) => i.code === c.spec.items[0]!.code);
      await submit('purchase_bill', await asOwner('POST', '/purchase/bills', { supplierId: party(supplier!.name), date: now, supplierBillNumber: 'W/3101', supplierBillDate: now, lines: [{ itemId: bought.id, quantity: '10', rate: bought.purchaseRate, taxRateId: bought.taxRateId }] }));
      await inBooks('POST', `/review/items/${submitted[0].id}/approve`, { expectedVersion: submitted[0].version, confirmed: true });
      await inBooks('POST', `/review/items/${submitted[1].id}/reject`, { expectedVersion: submitted[1].version, comment: 'The rate is lower than on the last bill. Please check it.' });
      await inBooks('POST', `/review/items/${submitted[2].id}/comments`, { body: 'Is this customer paying in advance?', visibility: 'shared' });
    });
    await steps.run(`${name}, figures to approve`, async () => rowsOf(await inBooks('GET', '/sign-offs')).length > 0, async () => {
      const done = await inBooks('POST', '/sign-offs', { kind: 'gstr3b', period: monthsBack(2), message: 'Please check the sales and the tax before we file.' });
      await asOwner('POST', `/sign-offs/${done.id}/approve`, { checked: true });
      await inBooks('POST', '/sign-offs', { kind: 'gstr1', period: monthsBack(1), message: 'Sales of last month, ready to file.', dueOn: addDays(now, 5) });
      const change = await inBooks('POST', '/sign-offs', { kind: 'gstr3b', period: monthsBack(1), message: 'Tax to pay for last month.', dueOn: addDays(now, 6) });
      await asOwner('POST', `/sign-offs/${change.id}/ask-changes`, { note: 'One purchase bill of the 28th is missing. I sent it today.' });
    });
    await steps.run(`${name}, own role`, async () => rowsOf(await asOwner('GET', `/companies/${c.id}/roles`)).some((r) => r.name === 'Shop counter staff'), () => asOwner('POST', `/companies/${c.id}/roles`, { name: 'Shop counter staff', description: 'Makes bills at the counter and sees the stock', permissionKeys: ['sales.view', 'sales.create', 'inventory.view'] }));
  }
  await steps.run('Group of companies', async () => rowsOf(await accountant.send(ids[0]!, 'GET', '/company-groups')).length > 0, async () => {
    const group = await accountant.send(ids[0]!, 'POST', '/company-groups', { name: 'All three businesses', companyIds: ids });
    await accountant.send(ids[0]!, 'POST', `/company-groups/${group.id}/adjustments`, { date: now, description: 'Sale from one company to another, taken out', lines: [{ accountKey: 'sales_accounts', debit: '12000.00', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '12000.00' }] });
  });
}

/** What the admin portal shows: other accounting firms with their clients, plans, bills, enquiries and a request to look at the books. */
export async function addAdminData(admin: Client, clients: FirmClient[], steps: Steps): Promise<void> {
  const get = (path: string) => admin.send('platform', 'GET', path);
  const post = (path: string, body: object = {}) => admin.send('platform', 'POST', path, body);
  const now = today();

  const firms = [
    { name: 'Kulkarni and Rao Associates', slug: 'kulkarni-rao', brand: 'Kulkarni Rao Books', owner: 'Shruti Kulkarni', clients: [{ name: 'Bluepeak Garments', state: '27', pan: 'AAJCB0000G', plan: 'gold', how: 'paid' }, { name: 'Tulsi Ayurveda Stores', state: '27', pan: 'AAKFT0000A', plan: 'silver', how: 'bill' }, { name: 'Riverside Cafe', state: '30', pan: 'ABFPR0000C', plan: 'silver', how: 'trial' }] },
    { name: 'Mehta Tax Advisors', slug: 'mehta-tax', brand: 'Mehta Accounts', owner: 'Nikhil Mehta', clients: [{ name: 'Shivam Auto Parts', state: '24', pan: 'AALFS0000P', plan: 'silver', how: 'paid' }, { name: 'Bright Kids Play School', state: '24', pan: 'AAETB0000S', plan: 'gold', how: 'trial' }] },
  ];
  await steps.run('Admin portal, seller on the bills', async () => Boolean((await get('/admin/billing/settings')).sellerName), async () => {
    const s = await get('/admin/billing/settings');
    await admin.send('platform', 'PUT', '/admin/billing/settings', { version: s.version, numberPrefix: s.numberPrefix, paymentTermsDays: s.paymentTermsDays, graceDays: s.graceDays, sellerName: 'Vitta - Finance (sample)', sellerAddress: 'Sample address, Pune 411001', paymentInstructions: 'Sample bill. Do not pay.' });
  });
  const plans: Json[] = rowsOf(await get('/admin/plans?status=active'));
  for (const f of firms) {
    await steps.run(`Admin portal, ${f.name}`, async () => rowsOf(await get(`/admin/partners?search=${encodeURIComponent(f.name)}`)).length > 0, async () => {
      const made = await post('/admin/partners/onboard', { name: f.name, slug: f.slug, brandName: f.brand, owner: { email: `owner@${f.slug}.example.com`, fullName: f.owner, phone: '0000000501' } });
      for (const c of f.clients) {
        const company = await post(`/ca-firms/${made.caFirmId}/clients`, { name: c.name, legalName: c.name, stateCode: c.state, pan: c.pan, gstin: gstinOf(c.state, c.pan) });
        const plan = plans.find((p) => p.code === c.plan);
        if (!plan) continue;
        const subscription = await post('/admin/subscriptions', { subjectType: 'company', subjectId: company.companyId, planId: plan.id, start: c.how === 'trial' ? 'trial' : 'bill_now' });
        if (c.how === 'paid') await post(`/admin/billing/invoices/${subscription.invoices[0].id}/mark-paid`, { paidOn: now, reference: `UTR 00000${c.pan.slice(0, 3)}` });
      }
    });
  }
  await steps.run('Admin portal, website enquiries', async () => rowsOf(await get('/platform/website-leads')).length > 0, async () => {
    const enquiries = [
      ['Kavita Rane', 'Rane Steel Traders', 'business', 'We have two shops and want stock and GST in one place. Please show us the app.'],
      ['Sandeep Iyer', 'Iyer and Partners', 'accountant', 'We look after 80 small businesses. How do our clients send their papers?'],
      ['Farida Khan', 'Khan Bakery', 'business', 'Can my cashier make bills without seeing the profit?'],
      ['Deepak Choudhary', 'Choudhary Software Services', 'partner', 'We would like to offer the app under our own name.'],
    ] as const;
    for (const [name, organisation, audience, message] of enquiries) await admin.send('', 'POST', '/public/website-leads', { name, organisation, audience, message, email: `${name.split(' ')[0]!.toLowerCase()}.enquiry@example.com`, consent: true, consentVersion: WEBSITE_LEAD_CONSENT_VERSION });
    const [, second, third] = rowsOf(await get('/platform/website-leads'));
    await admin.send('platform', 'PATCH', `/platform/website-leads/${second.id}`, { status: 'contacted' });
    await admin.send('platform', 'PATCH', `/platform/website-leads/${third.id}`, { status: 'closed' });
  });
  await steps.run('Admin portal, support access', async () => rowsOf(await get('/admin/support-access')).length > 0, async () => {
    const asked = await post('/admin/support-access', { companyId: clients[0]!.id, reason: 'The customer says a bill is missing from the GST report.' });
    await clients[0]!.owner.send(clients[0]!.id, 'POST', `/companies/${clients[0]!.id}/support-access/${asked.id}/approve`);
    await post('/admin/support-access', { companyId: clients[1]!.id, reason: 'Help with matching the bank statement.' });
  });
  await steps.run('Admin portal, invitation', async () => rowsOf(await get('/platform/invitations')).length > 0, async () => {
    const role = rowsOf(await get('/roles')).find((r) => r.slug === 'support-agent');
    await post('/platform/invitations', { email: 'support.agent@example.com', fullName: 'Aditi Menon', phone: '0000000601', roleIds: [role.id] });
  });
}
