import { confirm, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { Api, type Json } from '../support/api.ts';
import { dayFromToday, today } from '../support/company.ts';
import { demoUser, expect, openCompany, SPARE_PERSON, test } from '../support/test.ts';

const now = Date.now().toString(36);

/** A journal entry of Demo Company A that waits for the firm. Gives back its description. */
async function sendForReview(setup: Api, name: string): Promise<string> {
  const companies = await setup.must('GET', '/companies?pageSize=100');
  const here = { 'x-company-id': (companies.data ?? companies.items).find((c: Json) => c.name === 'Demo Company A').id };
  const ledger = async (wanted: string) => {
    const found = await setup.must('GET', `/masters/ledgers?pageSize=100&search=${wanted}`, undefined, here);
    return (found.data ?? found.items).find((l: Json) => l.name === wanted).id;
  };
  const narration = `${name} ${now}`;
  const lines = [{ ledgerId: await ledger('Rent'), debit: '1200', credit: '0' }, { ledgerId: await ledger('Cash'), debit: '0', credit: '1200' }];
  // Only somebody of the company can send work to the firm, so a person joins it first.
  const clerk = new Api(SPARE_PERSON);
  const { user } = await clerk.signIn();
  const roles = await setup.must('GET', '/roles?pageSize=100');
  const role = (roles.data ?? roles.items ?? roles).find((r: Json) => r.slug === 'data-entry-operator');
  await setup.send('POST', `/users/${user.id}/role-assignments`, { roleId: role.id, scopeType: 'company', scopeId: here['x-company-id'] });
  const voucher = await clerk.must('POST', '/accounting/vouchers', { type: 'journal', date: today(), narration, lines, post: false }, here);
  await clerk.must('POST', '/review/submissions', { documentType: 'manual_voucher', documentId: voucher.id, documentVersion: voucher.version }, here);
  return narration;
}

test.describe('Accounting firm', () => {
  test.use({ person: demoUser('ca-owner') });
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openCompany(page, 'Demo CA Firm');
  });

  test('all clients on one screen @quick', async ({ page }) => {
    await page.goto('/practice/overview');
    await expect(row(main(page), 'Demo Company A')).toBeVisible();
    await expect(row(main(page), 'Demo Company B')).toBeVisible();
    // Company C belongs to another firm.
    await expect(row(main(page), 'Demo Company C')).toHaveCount(0);
  });

  test('add a client', async ({ page }) => {
    await page.goto('/practice/clients');
    const form = await openWindow(page, 'Add client');
    await type(form, 'Client name', `Client ${now}`);
    await pick(form, 'State', 'Maharashtra');
    await finish(form, 'Add client');
    await page.goto('/practice/clients');
    await main(page).getByRole('searchbox').fill(`Client ${now}`);
    await expect(row(main(page), `Client ${now}`)).toContainText('Active');
  });

  test('check a document a client sent and approve it', async ({ page, setup }) => {
    const what = await sendForReview(setup, 'Rent to approve');
    await page.goto('/practice/review');
    await main(page).getByRole('cell', { name: what, exact: true }).click();
    await expect(main(page)).toContainText('₹1,200.00');
    await press(main(page), /^Approve/);
    await expect(page.getByRole('dialog')).toContainText("This posts to Demo Company A's books.");
    await confirm(page, /^Approve/);
    await page.goto('/practice/review');
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await expect(row(main(page), what)).toHaveCount(0);
  });

  test('send a document back with a reason', async ({ page, setup }) => {
    const what = await sendForReview(setup, 'Rent to send back');
    await page.goto('/practice/review');
    await main(page).getByRole('cell', { name: what, exact: true }).click();
    await press(main(page), /Send back|Return/);
    await type(page.getByRole('dialog'), 'What needs to change', 'Please add the bill number.');
    await finish(page.getByRole('dialog'), 'Return');
    await page.goto('/practice/review');
    await main(page).getByRole('radio', { name: /^Returned/ }).click();
    await expect(row(main(page), what)).toBeVisible();
  });

  test('give a task to someone and finish it', async ({ page }) => {
    await page.goto('/practice/tasks');
    const form = await openWindow(page, /Add/);
    await type(form, 'What has to be done', `Match the bank ${now}`);
    await pick(form, 'Client', 'Demo Company B');
    await type(form, 'Due date', dayFromToday(3));
    await finish(form, 'Add task');
    await page.goto('/practice/tasks');
    const task = main(page).getByRole('article').filter({ hasText: `Match the bank ${now}` });
    await expect(task).toContainText('Demo Company B');
    await press(task, /^Take/);
    await press(task, /^Start/);
    await expect(main(page).getByRole('region', { name: 'In progress' })).toContainText(`Match the bank ${now}`);
    await press(task, /^(Finish|Done|Mark)/);
    await expect(main(page).getByRole('region', { name: 'Done' })).toContainText(`Match the bank ${now}`);
  });

  test('ask a client for documents, and the client sees it', async ({ page, openAs }) => {
    await page.goto('/practice/requests');
    await press(main(page), 'Request documents');
    await page.getByRole('option', { name: /Demo Company A/ }).click();
    const form = page.getByRole('dialog', { name: 'Ask the client' });
    await type(form, 'Title', `Bank statement ${now}`);
    await type(form, 'Message', 'Please send the December statement.');
    await press(form, /^(Send|Ask)/);
    await expect(form).toBeHidden();
    const client = await openAs(demoUser('business-owner'));
    await client.goto('/requests');
    await expect(row(main(client), `Bank statement ${now}`)).toBeVisible();
  });

  test('a customer sends a paper and it lands with the firm', async ({ page, openAs }) => {
    const customer = await openAs(demoUser('portal-customer'));
    await customer.goto('/');
    await press(main(customer), 'Purchase bills');
    const form = customer.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles({ name: `bill-${now}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n% ${now}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`) });
    await press(form, /^Send/);
    await expect(form).toBeHidden();
    await page.goto('/practice/papers');
    await expect(row(main(page), `bill-${now}.pdf`)).toContainText('Demo Company A');
  });

  test('give a customer a login', async ({ page }) => {
    await page.goto('/practice/papers/customers');
    await press(row(main(page), 'Demo Company B'), /./);
    const form = page.getByRole('dialog');
    await fillIn(form, { 'Name of the person': 'Shop Owner', 'Mobile number or email': `shop-${now}@example.com` });
    await press(form, 'Make login');
    await expect(form).toContainText('Login for Shop Owner is ready');
    await expect(form).toContainText('First password');
  });

  test('staff list, GST status and year-end status', async ({ page }) => {
    await page.goto('/practice/team');
    await expect(row(main(page), 'demo-ca-manager')).toContainText('CA Manager');
    await page.goto('/practice/gst');
    await expect(row(main(page), 'Demo Company A')).toBeVisible();
    await page.goto('/practice/year-end');
    await expect(row(main(page), 'Demo Company A')).toBeVisible();
  });
});
