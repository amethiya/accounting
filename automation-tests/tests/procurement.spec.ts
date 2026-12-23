import { confirm, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Buying approvals (procurement)', () => {
  useCompany({ features: ['procurement', 'purchase_orders'] }, async (c) => {
    await c.supplier('Bharat Supply');
    await c.item('Pen', { purchaseRate: '60' });
  });

  test('ask for items, send, approve and order', async ({ page }) => {
    await page.goto('/procurement/requests');
    const form = await openWindow(page, 'Ask for items');
    await type(form, 'What is it for', 'Office pens');
    await pick(form, 'Item 1', 'Pen');
    await type(form, 'Quantity 1', '10');
    await type(form, 'Expected price 1', '60');
    await finish(form);
    await expect(main(page)).toContainText('Office pens');
    await press(main(page), /send/i);
    await confirm(page, 'Send for approval');
    await press(main(page), 'Approve');
    await press(page.getByRole('alertdialog'), 'Approve');
    // Nobody may approve their own request unless the owner allows it.
    await expect(page.getByRole('alertdialog')).toContainText('Someone else has to approve your own request.');
    const address = page.url();
    await page.goto('/procurement/settings');
    await main(page).getByRole('checkbox', { name: 'People may approve their own requests' }).click();
    await press(main(page), 'Save');
    await expect(main(page).getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
    await page.goto(address);
    await press(main(page), 'Approve');
    await confirm(page, 'Approve');
    await expect(main(page).getByText('Approved', { exact: true }).first()).toBeVisible();
    await press(main(page), /order/i);
    await pick(page.getByRole('dialog'), 'Supplier', 'Bharat Supply');
    await finish(page.getByRole('dialog', { name: 'Make a purchase order' }), 'Make a purchase order');
    await page.goto('/purchase/orders');
    await expect(row(main(page), 'Bharat Supply')).toContainText('₹600.00');
  });
});
