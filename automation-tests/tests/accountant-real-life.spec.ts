import { addLine, main, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import type { TestCompany } from '../support/company.ts';
import { useFirm } from '../support/firm.ts';
import { expect, openCompany, test } from '../support/test.ts';

/** Things that happen on a normal working day and that a clean, single-tab test never meets. */
test.describe('An accountant on a normal day', () => {
  let shop: TestCompany;
  let mill: TestCompany;
  const firm = useFirm(async (f) => {
    shop = await f.client();
    mill = await f.client(['loans']);
    for (const c of [shop, mill]) {
      await c.customer('Asha Stores');
      await c.item('Pen', { saleRate: '100', openingStock: '500', openingStockRate: '60' });
    }
  });
  const bar = (page: import('@playwright/test').Page) => page.getByRole('banner');

  test('two tabs, two clients: each tab keeps its own client, also after a reload @quick', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    const second = await page.context().newPage();
    const site = new URL(page.url()).origin;
    await second.goto(site);
    await openCompany(second, mill.name);
    await page.reload();
    await expect(bar(page)).toContainText(shop.name);
    await second.reload();
    await expect(bar(second)).toContainText(mill.name);
    await second.close();
  });

  test('many tabs opened at once all open the same client', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    const site = new URL(page.url()).origin;
    const tabs = await Promise.all(['/sales/invoices', '/purchase/bills', '/accounting/trial-balance', '/masters/items', '/banking/receipts'].map(async (path) => {
      const tab = await page.context().newPage();
      await tab.goto(site + path);
      return { tab, path };
    }));
    for (const { tab, path } of tabs) {
      await expect(bar(tab)).toContainText(shop.name);
      await expect(tab).toHaveURL(site + path);
      await tab.close();
    }
  });

  test('a page of a client opened while the firm is chosen asks which client first', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, firm.name);
    await page.goto('/accounting/trial-balance');
    await expect(main(page)).not.toContainText('₹0.00');
    await main(page).getByRole('button').first().click();
    await page.getByRole('option').filter({ hasText: shop.name }).first().click();
    await expect(bar(page)).toContainText(shop.name);
    await expect(page).toHaveURL(/accounting\/trial-balance/);
    await expect(main(page).getByRole('heading', { name: 'Trial balance' }).first()).toBeVisible();
  });

  test('the menu shows where you are', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto('/masters/tax-rates');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Tax rates' })).toBeInViewport();
  });

  test('pressing "Post" twice makes one invoice', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '7');
    await press(main(page), 'Save and post');
    await page.getByRole('dialog').or(page.getByRole('alertdialog')).last().getByRole('button', { name: /^Post/ }).last().dblclick();
    await expect(main(page).getByText('Posted', { exact: true }).first()).toBeVisible();
    const made = await shop.get('/sales/invoices?pageSize=100');
    expect((made.data ?? made.items).filter((d: { grandTotal: string }) => Number(d.grandTotal) === 826)).toHaveLength(1);
  });

  test('the internet drops while saving: nothing typed is lost, and it saves once', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '9');
    // The server gets the invoice, but the answer never arrives. The person can't know that and tries again.
    let lost = false;
    await page.route('**/api/v1/sales/invoices', async (route) => {
      if (route.request().method() !== 'POST' || lost) return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort('connectionreset');
    });
    await press(main(page), 'Save draft');
    await expect.poll(() => lost).toBe(true);
    await expect(main(page).getByRole('textbox', { name: 'Quantity, line 1' })).toHaveValue(/^9/);
    await press(main(page), 'Save draft');
    await expect(main(page).getByText('Draft saved.')).toBeVisible();
    const made = await shop.get('/sales/invoices?pageSize=100');
    expect((made.data ?? made.items).filter((d: { grandTotal: string }) => Number(d.grandTotal) === 1062)).toHaveLength(1);
  });

  test('two people change the same draft: the second is told, not overwritten', async ({ page }) => {
    const asha = (await shop.get('/masters/parties?pageSize=10&search=Asha')).data[0];
    const pen = (await shop.get('/masters/items?pageSize=10&search=Pen')).data[0];
    const { document } = await shop.post('/sales/invoices', { customerId: asha.id, date: new Date().toISOString().slice(0, 10), lines: [{ itemId: pen.id, quantity: '1', rate: '100', taxRateId: pen.taxRateId }], post: false });
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto(`/sales/invoices/${document.id}`);
    await press(main(page), 'Edit');
    const other = await page.context().newPage();
    await other.goto(new URL(page.url()).origin + `/sales/invoices/${document.id}`);
    await press(main(other), 'Edit');
    await type(main(other), 'Quantity, line 1', '2');
    await press(main(other), 'Save draft');
    await expect(main(other).getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
    await other.close();
    await type(main(page), 'Quantity, line 1', '3');
    await press(main(page), 'Save draft');
    await expect(page.getByText(/changed (by|since|while)|someone else/i).first()).toBeVisible();
    expect(Number((await shop.get(`/sales/invoices/${document.id}`)).lines?.[0]?.quantity ?? (await shop.get(`/sales/invoices/${document.id}`)).document.lines[0].quantity)).toBe(2);
  });

  test('amounts copied from a bank or Excel are understood', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto('/accounting/vouchers/new');
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await pick(main(page), /^Ledger.*1/, 'Rent');
    const debit = main(page).getByRole('textbox', { name: /^Debit.*1/ });
    await debit.fill('₹ 1,23,456.78 ');
    await debit.blur();
    await expect(debit).toHaveValue('123456.78');
  });

  test('leaving a half-filled form asks first', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, shop.name);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '5');
    await page.getByRole('navigation').getByRole('link', { name: 'Quotations' }).click();
    const question = page.getByRole('alertdialog').or(page.getByRole('dialog')).last();
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(main(page).getByRole('textbox', { name: 'Quantity, line 1' })).toHaveValue(/^5/);
    // The same question for Cancel. This time the person means it.
    await press(main(page), 'Cancel');
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/sales\/invoices$/);
  });

  test('a day of work in one client never shows in the other', async ({ page }) => {
    await page.goto('/');
    await openCompany(page, mill.name);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '11');
    await saveAndPost(page);
    await openCompany(page, shop.name);
    await page.goto('/sales/invoices');
    await expect(main(page).getByRole('table')).toBeVisible();
    await expect(row(main(page), '1,298.00')).toHaveCount(0);
  });
});
