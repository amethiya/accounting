import { fillIn, finish, main, openWindow, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Stock and godowns', () => {
  useCompany({ features: ['inventory', 'multi_godown'] }, async (c) => {
    await c.item('Pen', { openingStock: '100', openingStockRate: '60', reorderLevel: '10' });
    await c.item('Chair', { openingStock: '3', openingStockRate: '900', reorderLevel: '10' });
  });

  test('the stock list shows quantity and value @quick', async ({ page }) => {
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Pen')).toContainText('100');
    await expect(row(main(page), 'Pen')).toContainText('₹6,000.00');
    await expect(row(main(page), 'Chair')).toContainText('₹2,700.00');
  });

  test('only items below their reorder level are on the low stock list', async ({ page }) => {
    await page.goto('/inventory/reports/low-stock');
    await expect(row(main(page), 'Chair')).toContainText('7');
    await expect(row(main(page), 'Pen')).toHaveCount(0);
  });

  test('add a godown and move stock to it: the total stays the same', async ({ page }) => {
    await page.goto('/inventory/godowns');
    const form = await openWindow(page, 'New godown');
    await fillIn(form, { Name: 'Nashik Godown' });
    await finish(form);
    await page.goto('/inventory/transfers/new');
    await pick(main(page), 'To godown', 'Nashik Godown');
    await pick(main(page), 'Item, line 1', 'Pen');
    await type(main(page), 'Quantity, line 1', '40');
    await saveAndPost(page);
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Pen')).toContainText('100');
    await main(page).getByRole('radio', { name: 'By godown' }).click();
    await expect(row(main(page), 'Pen', 'Nashik Godown')).toContainText('40');
  });

  test('a stock adjustment for broken goods lowers the stock', async ({ page }) => {
    await page.goto('/inventory/adjustments/new');
    await pick(main(page), 'Item, line 1', 'Chair');
    await type(main(page), 'Quantity, line 1', '1');
    await pick(main(page), 'Reason, line 1', 'Damage');
    await saveAndPost(page);
    await page.goto('/inventory/reports/valuation');
    await expect(row(main(page), 'Chair')).toContainText('₹1,800.00');
  });

  test('stock cannot be moved to the same godown', async ({ page }) => {
    await page.goto('/inventory/transfers/new');
    await pick(main(page), 'Item, line 1', 'Pen');
    await type(main(page), 'Quantity, line 1', '1');
    await press(main(page), 'Save and post');
    await expect(main(page)).toContainText(/choose|select|required/i);
    await expect(page).toHaveURL(/transfers\/new/);
  });
});
