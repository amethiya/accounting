import { finish, main, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Shop billing', () => {
  useCompany({ features: ['pos'] }, async (c) => {
    await c.item('Pen', { code: '8901', saleRate: '100', openingStock: '50', openingStockRate: '60' });
  });

  test('start a shift, sell for cash and give the right change', async ({ page }) => {
    await page.goto('/pos/counter');
    await type(main(page), 'Cash in the drawer now', '500');
    await press(main(page), 'Start your shift');
    await main(page).getByRole('button', { name: /Pen/ }).first().click();
    await press(main(page), 'Take payment');
    // 100 + 18 % GST is 118. The customer hands over 200, so 82 goes back.
    await expect(page.getByRole('dialog')).toContainText('To pay₹118.00');
    await type(page.getByRole('dialog'), 'Cash', '200');
    await expect(page.getByRole('dialog')).toContainText('Change to give₹82.00');
    await press(page.getByRole('dialog'), 'Finish sale');
    await expect(page.getByRole('dialog')).toContainText('Sale finished');
    await expect(page.getByRole('dialog')).toContainText('CGST₹9.00');
    await press(page.getByRole('dialog'), 'New sale');
    // The sale is an invoice like any other, and one pen left the shelf.
    await page.goto('/sales/invoices');
    await expect(row(main(page), '118.00')).toBeVisible();
    await page.goto('/pos/shifts');
    // The drawer should hold 500 + 118. Counting 600 leaves it 18 short.
    await expect(row(main(page), 'Open')).toContainText('₹618.00');
    await main(page).getByRole('cell', { name: /SH-/ }).first().click();
    await press(main(page), 'Close shift');
    await type(page.getByRole('dialog'), 'Cash counted', '600');
    await finish(page.getByRole('dialog'), 'Close shift');
    await page.goto('/pos/shifts');
    await expect(row(main(page), 'SH-')).toContainText('₹18.00');
  });
});
