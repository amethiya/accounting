import { download, finish, main, press, row } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Reports and home screen', () => {
  // One sale and one purchase with easy numbers, so every report below can be checked by hand:
  // sold 10 pens at 100 = 1,000 + 180 GST. Bought 20 pens at 60 = 1,200 + 216 GST.
  useCompany({ features: ['inventory'] }, async (c) => {
    const pen = await c.item('Pen');
    const customer = await c.customer('Asha Stores');
    const supplier = await c.supplier('Bharat Supply', { gstin: '27AAACR5055K1Z7' });
    await c.bill(supplier.id, pen.id, '20', '60');
    await c.invoice(customer.id, pen.id, '10', '100');
  });

  test('profit and loss: sales, purchases and profit are right @quick', async ({ page }) => {
    await page.goto('/reports/profit-and-loss');
    await expect(main(page)).toContainText('₹1,000.00');
    await expect(main(page)).toContainText('₹400.00');
  });

  test('balance sheet: both sides are equal @quick', async ({ page }) => {
    await page.goto('/reports/balance-sheet');
    const totals = main(page).getByRole('row').filter({ hasText: /^Total/ });
    await expect(totals.first()).toBeVisible();
    const amounts = (await totals.allTextContents()).map((text) => text.match(/₹[\d,.]+/)?.[0]);
    expect(amounts.length).toBeGreaterThan(1);
    expect(amounts.at(-1)).toBe(amounts.at(-2));
  });

  test('trial balance: debit and credit totals are equal @quick', async ({ page }) => {
    await page.goto('/accounting/trial-balance');
    const total = main(page).getByRole('row').filter({ hasText: /^Total/ }).last();
    await expect(total).toBeVisible();
    const amounts = (await total.textContent())!.match(/₹[\d,]+\.\d\d/g)!;
    expect(amounts.length).toBeGreaterThanOrEqual(2);
    expect(amounts.at(-1)).toBe(amounts.at(-2));
  });

  test('sales register', async ({ page }) => {
    await page.goto('/reports/sales-register');
    await expect(row(main(page), 'Asha Stores')).toContainText('₹1,180.00');
  });

  test('purchase register', async ({ page }) => {
    await page.goto('/reports/purchase-register');
    await expect(row(main(page), 'Bharat Supply')).toContainText('₹1,416.00');
  });

  test('sales by item and by customer', async ({ page }) => {
    await page.goto('/reports/item-wise-sales');
    await expect(row(main(page), 'Pen')).toContainText('₹1,000.00');
    await page.goto('/reports/customer-summary');
    await expect(row(main(page), 'Asha Stores')).toContainText('1,180.00');
  });

  test('purchases by item and by supplier', async ({ page }) => {
    await page.goto('/reports/item-wise-purchases');
    await expect(row(main(page), 'Pen')).toContainText('₹1,200.00');
    await page.goto('/reports/supplier-summary');
    await expect(row(main(page), 'Bharat Supply')).toContainText('1,416.00');
  });

  test('day book lists both entries', async ({ page }) => {
    await page.goto('/accounting/day-book');
    await expect(main(page)).toContainText('Asha Stores');
    await expect(main(page)).toContainText('Bharat Supply');
  });

  test('money to receive and to pay', async ({ page }) => {
    await page.goto('/outstanding/receivables');
    await expect(row(main(page), 'Asha Stores')).toContainText('1,180.00');
    await page.goto('/outstanding/payables');
    await expect(row(main(page), 'Bharat Supply')).toContainText('1,416.00');
  });

  for (const kind of ['Excel', 'PDF']) {
    test(`download a report as ${kind}`, async ({ page }) => {
      await page.goto('/reports/sales-register');
      await expect(row(main(page), 'Asha Stores')).toBeVisible();
      await press(main(page), 'Export');
      await page.getByRole('dialog').getByRole('radio', { name: kind }).click();
      const file = await download(page, () => press(page.getByRole('dialog'), 'Download'));
      expect(file.suggestedFilename()).toMatch(kind === 'PDF' ? /\.pdf$/ : /\.xlsx$/);
    });
  }

  test('home screen: the big numbers match the books', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).getByRole('region', { name: 'Business at a glance' })).toContainText('₹1,000.00');
    await expect(main(page)).toContainText('₹1,180.00');
  });

  test('home screen: choose which cards show', async ({ page }) => {
    await page.goto('/');
    await press(main(page), 'Choose cards');
    const card = main(page).getByRole('heading', { name: 'Top five customers' });
    await page.getByRole('dialog').getByRole('checkbox', { name: 'Top five customers' }).click();
    await finish(page.getByRole('dialog'), /^(Save|Done|Apply)/);
    await expect(card).toHaveCount(0);
  });

  test('the income-tax papers open for the year', async ({ page }) => {
    await page.goto('/reports/itr-pack');
    await expect(main(page)).toContainText('Sheets in the workbook');
    await expect(main(page).getByRole('button', { name: /Download/ }).first()).toBeEnabled();
  });
});
