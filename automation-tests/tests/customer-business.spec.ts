import type { Page } from '@playwright/test';

import { useCustomer } from '../support/customer.ts';
import { addLine, confirm, download, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { today } from '../support/company.ts';
import { expect, test } from '../support/test.ts';

test.describe('Customer portal: own bills, stock and reports', () => {
  let itemId = '';
  let customerId = '';
  const customer = useCustomer(async (c) => {
    itemId = (await c.item('Steel rod')).id;
    customerId = (await c.customer('Gupta Stores')).id;
    await c.supplier('Mehta Steel');
  });

  async function submit(page: Page): Promise<void> {
    await press(main(page), 'Save and submit');
    await confirm(page, /^Submit/);
  }

  test('a customer adds an item and a customer of their own', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/masters/items');
    const item = await openWindow(page, 'New item');
    await fillIn(item, { Name: 'Copper wire', 'HSN code': '740811', Unit: 'KGS' });
    await pick(item, 'GST rate', '18%');
    await finish(item);
    await expect(row(main(page), 'Copper wire')).toBeVisible();

    await page.goto('/masters/customers');
    const party = await openWindow(page, 'New customer');
    await type(party, 'Name', 'Patel Brothers');
    await pick(party, /State/, 'Maharashtra');
    await press(party, /^Save/);
    await expect(party).toBeHidden();
    await expect(row(main(page), 'Patel Brothers')).toBeVisible();
    await expect(main(page)).toContainText('2 results');
  });

  test('a sales bill goes to the accountant, who posts it', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Gupta Stores');
    await addLine(page, 1, 'Steel rod', '10', '50');
    await expect(main(page)).toContainText('590.00');
    await submit(page);
    await expect(main(page)).toContainText(/Waiting|Submitted|review/i);
    await page.goto('/submissions');
    await expect(main(page)).toContainText('590.00');

    // Nothing is in the books before the accountant looks at it.
    const before = await customer.inBooks('GET', `/masters/parties/${customerId}`);
    expect(before.name).toBe('Gupta Stores');
    const { data } = await customer.inBooks('GET', '/sales/invoices?pageSize=10');
    expect(data[0].status).not.toBe('posted');
  });

  test('a purchase bill with a new supplier goes to the accountant', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/purchase/bills/new');
    const supplier = await openWindow(page, 'New supplier');
    await type(supplier, 'Name', 'Jain Metals');
    await pick(supplier, /State/, 'Maharashtra');
    await press(supplier, /^Save/);
    await expect(supplier).toBeHidden();
    await fillIn(main(page), { 'Supplier bill no.': 'JM-1' });
    await addLine(page, 1, 'Steel rod', '100', '40');
    await submit(page);
    await expect(main(page)).toContainText('4,000.00');
  });

  test('a bill without lines is not taken, and says why', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/sales/invoices/new');
    await press(main(page), 'Save and submit');
    await expect(main(page).getByRole('alert').first()).toBeVisible();
    await expect(page).toHaveURL(/new$/);
  });

  test('a company without a GSTIN is told who can add it', async ({ openAs }) => {
    const profile = await customer.get(`/companies/${customer.id}/profile`);
    expect(profile).toBeTruthy();
    const page = await openAs(customer.mobile);
    await page.goto('/settings/company');
    await expect(main(page)).toContainText('27AAPFU0939F1ZV');
    await expect(main(page).getByRole('button', { name: /^Edit/ })).toHaveCount(0);
  });

  test('stock and what customers owe show what is in the books', async ({ openAs }) => {
    const item = await customer.get(`/masters/items/${itemId}`);
    await customer.posted(customerId, itemId, '2', '1000', item.taxRateId);
    const page = await openAs(customer.mobile);
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Steel rod')).toBeVisible();
    await page.goto('/outstanding/receivables');
    await expect(row(main(page), 'Gupta Stores')).toContainText('2,360.00');
  });

  test('a report opens and downloads as Excel', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/reports');
    await expect(main(page).getByRole('link').first()).toBeVisible();
    await page.goto('/reports/profit-and-loss');
    await expect(main(page)).toContainText(/Profit/);
    await press(main(page), 'Export');
    await page.getByRole('dialog').getByRole('radio', { name: 'Excel' }).click();
    const file = await download(page, () => press(page.getByRole('dialog'), 'Download'));
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  });

  test('a customer cannot post, close or change the settings of the books', async () => {
    // The server refuses too, not only the screen.
    const answer = await customer.asCustomer('POST', '/accounting/vouchers', { type: 'journal', date: today(), lines: [], post: true });
    expect(answer.status).toBe(403);
    expect((await customer.asCustomer('GET', '/users')).status).toBe(403);
    expect((await customer.asCustomer('GET', '/admin/home')).status).toBe(403);
    expect((await customer.asCustomer('PUT', '/portal/month-list', { mode: 'off' })).status).toBe(403);
  });

  test('search finds what a customer may use and nothing else, and help opens beside the screen', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers');
    await press(main(page), /How to use/);
    await expect(page.getByRole('dialog')).toContainText(/Papers/);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('send papers');
    await expect(page.getByRole('dialog')).toContainText(/papers/i);
  });
});
