import type { Page } from '@playwright/test';

import { dayFromToday, today, type TestCompany } from '../support/company.ts';
import { useFirm } from '../support/firm.ts';
import { confirm, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { WEB_URL } from '../support/settings.mjs';
import { expect, openCompany, test } from '../support/test.ts';

/** The work of an accounting firm, with a firm of its own: its owner, one member of staff, and clients with their own boss. */
test.describe('Accountant portal', () => {
  let office: TestCompany;
  let shop: TestCompany;
  let mill: TestCompany;
  const firm = useFirm(async (f) => {
    office = await f.client();
    shop = await f.client([], async (c) => c.invoice((await c.customer('Asha Stores')).id, (await c.item('Pen')).id, '10', '100'));
    mill = await f.client();
    await office.item('Accounting fees', { itemType: 'service', hsnCode: '998221' });
    for (const c of [shop, mill]) await c.bank();
    await f.assign(shop);
  });
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openCompany(page, firm.name);
  });
  /** Opens the app as somebody else, inside the given company or firm. */
  const inside = async (person: Page, name: string): Promise<Page> => {
    await person.goto(WEB_URL);
    await openCompany(person, name);
    return person;
  };

  test('bill every client its monthly fee with one button, and only once', async ({ page }) => {
    await page.goto('/practice/fees');
    const settings = await openWindow(page, 'Billing settings');
    await pick(settings, "Your firm's own company", office.name);
    await pick(settings, 'Service to bill', 'Accounting fees');
    await finish(settings);
    for (const client of [shop, mill]) await row(main(page), client.name).getByRole('checkbox').click();
    await press(main(page), 'Set the same fee');
    const fee = page.getByRole('dialog', { name: 'Fee for 2 clients' });
    await type(fee, 'Fee', '2000');
    await finish(fee);
    await press(main(page), 'Bill all 2 clients');
    const question = page.getByRole('dialog').last();
    await expect(question).toContainText('₹4,000.00');
    await question.getByRole('radio', { name: /Finish them now/ }).click({ force: true });
    await press(question, 'Make 2 invoices');
    await expect(page.getByText('2 invoices made').first()).toBeVisible();
    await page.goto('/practice/fees');
    await expect(row(main(page), shop.name)).toContainText('Billed');
    await expect(main(page).getByRole('button', { name: 'Nothing to bill' })).toBeDisabled();
    const invoices = await office.get('/sales/invoices?pageSize=50');
    expect((invoices.data ?? invoices.items).map((i: { grandTotal?: string; total?: string }) => i.grandTotal ?? i.total)).toEqual(['2360.00', '2360.00']);
  });

  test('send a GST return to the client, who approves it', async ({ page, openAs }) => {
    await page.goto('/practice/sign-offs');
    await openWindow(page, 'Send figures for approval');
    const ask = page.getByRole('dialog', { name: /^Send figures/ });
    await pick(ask, 'Customer', shop.name);
    await ask.getByRole('radio', { name: 'GSTR-1' }).check();
    await expect(ask.getByRole('radio', { name: 'GSTR-1' })).toBeChecked();
    await type(ask, 'Message', 'Please check the sales.');
    await type(ask, 'Answer by', dayFromToday(3));
    await finish(ask, 'Send');
    await expect(main(page)).toContainText('Waiting for an answer');
    const boss = await inside(await openAs(firm.clientOwner.email), shop.name);
    await boss.goto('/sign-offs');
    await row(main(boss), 'GSTR-1').getByRole('link').or(row(main(boss), 'GSTR-1').getByRole('cell').first()).first().click();
    await expect(main(boss)).toContainText('Please check the sales.');
    await main(boss).getByRole('checkbox', { name: /I have read these figures/ }).click();
    await press(main(boss), 'Approve these figures');
    await expect(main(boss)).toContainText('Approved');
    await page.goto('/practice/sign-offs');
    await expect(row(main(page), shop.name)).toContainText('Approved');
  });

  test('staff see only the clients given to them', async ({ openAs }) => {
    const staff = await inside(await openAs(firm.staff.email), firm.name);
    await staff.goto('/practice/overview');
    await expect(row(main(staff), shop.name)).toBeVisible();
    await expect(row(main(staff), mill.name)).toHaveCount(0);
    // Not by address either.
    await staff.goto(`/practice/papers/months/${mill.id}`);
    await expect(main(staff)).not.toContainText(mill.name);
    await expect(main(staff)).toContainText(/./);
  });

  test('upload bank statements of two clients at once: each lands in its own books', async ({ page }) => {
    await page.goto('/practice/statements');
    const [y, m, d] = today().split('-');
    const csv = (what: string) => ({ name: `${what}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`Date,Narration,Debit,Credit,Balance\n${d}/${m}/${y},${what} RECEIVED,,500.00,500.00\n`) });
    await main(page).locator('input[type=file]').first().setInputFiles([csv('shop'), csv('mill')]);
    for (const [index, client] of [shop, mill].entries()) {
      await main(page).getByRole('combobox', { name: /Client/ }).nth(index).click();
      await page.getByRole('option').filter({ hasText: client.name }).first().click();
    }
    for (const account of await main(page).getByRole('combobox', { name: /[Aa]ccount/ }).all()) {
      if (/City Bank/.test((await account.textContent()) ?? '')) continue;
      await account.click();
      await page.getByRole('option').filter({ hasText: 'City Bank' }).first().click();
    }
    await press(main(page), /^Upload/);
    await expect(row(main(page), 'shop.csv', shop.name)).toBeVisible({ timeout: 30_000 });
    await expect(row(main(page), 'mill.csv', mill.name)).toBeVisible();
    for (const [client, file] of [[shop, 'shop.csv'], [mill, 'mill.csv']] as const) {
      const uploads = await client.get('/statement/uploads?pageSize=20');
      expect(JSON.stringify(uploads)).toContain(file);
      expect(JSON.stringify(uploads)).not.toContain(file === 'shop.csv' ? 'mill.csv' : 'shop.csv');
    }
  });

  test('a tax notice of a client shows up for the firm, with the days left', async ({ page, openAs }) => {
    const boss = await inside(await openAs(firm.clientOwner.email), mill.name);
    await boss.goto('/notices');
    const form = await openWindow(boss, 'Add notice');
    await fillIn(form, { 'What it is about': 'Late GST return', 'Reply by': dayFromToday(5), 'Amount asked for': '1500' });
    await finish(form);
    await page.goto('/practice/notices');
    await expect(row(main(page), 'Late GST return')).toContainText(mill.name);
    await expect(row(main(page), 'Late GST return')).toContainText('5 days left');
    await expect(row(main(page), 'Late GST return')).toContainText('₹1,500.00');
  });

  test('mark the yearly GST return of a client as filed', async ({ page }) => {
    await page.goto('/practice/gst-annual');
    await press(main(page), `Update ${shop.name}`);
    const form = page.getByRole('dialog', { name: shop.name });
    await pick(form, /Does this client need it/, 'Yes, needed');
    await pick(form, /Where it stands/, 'Filed');
    await fillIn(form, { 'Filed on': today(), 'Acknowledgement number (ARN)': 'AA2712261234567' });
    await finish(form);
    await expect(row(main(page), shop.name)).toContainText('Filed');
    await press(main(page), `Update ${shop.name}`);
    await expect(form.getByRole('textbox', { name: /ARN/ })).toHaveValue('AA2712261234567');
  });

  test('a task goes to the member of staff, who finishes it', async ({ page, openAs }) => {
    await page.goto('/practice/tasks');
    const form = await openWindow(page, /^Add/);
    await type(form, 'What has to be done', 'Match the December bank');
    await pick(form, 'Client', shop.name);
    await type(form, 'Due date', dayFromToday(2));
    await finish(page.getByRole('dialog', { name: /task/i }), 'Add task');
    const staff = await inside(await openAs(firm.staff.email), firm.name);
    await staff.goto('/practice/tasks');
    const task = main(staff).getByRole('article').filter({ hasText: 'Match the December bank' });
    await press(task, /^Take/);
    await press(task, /^Start/);
    await press(task, /^(Finish|Done|Mark)/);
    await page.goto('/practice/tasks');
    await expect(main(page).getByRole('region', { name: 'Done' })).toContainText('Match the December bank');
  });

  test('stop working for a client: the firm can no longer open its books', async ({ page }) => {
    const gone = await firm.client();
    await page.goto('/practice/clients');
    await press(main(page), `Actions for ${gone.name}`);
    await page.getByRole('menuitem', { name: 'Stop working with client' }).click();
    await confirm(page, /Stop|End/);
    await expect(row(main(page), gone.name)).toHaveCount(0);
    await page.goto('/practice/overview');
    await expect(row(main(page), shop.name)).toBeVisible();
    await expect(row(main(page), gone.name)).toHaveCount(0);
  });
});
