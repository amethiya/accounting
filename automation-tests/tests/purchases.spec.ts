import { addLine, confirm, fromMore, main, pick, press, row, saveAndIssue, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Purchases', () => {
  let supplier = '';
  let pen = '';
  const company = useCompany({ features: ['purchase_orders'] }, async (c) => {
    supplier = (await c.supplier('Bharat Supply', { gstin: '27AAPFU0939F1ZV' })).id;
    pen = (await c.item('Pen', { purchaseRate: '60' })).id;
  });

  test('enter and post a bill: GST credit and the amount payable are right @quick', async ({ page }) => {
    await page.goto('/purchase/bills/new');
    await pick(main(page), 'Supplier', 'Bharat Supply');
    await type(main(page), 'Supplier bill no.', 'BS-101');
    await addLine(page, 1, 'Pen', '10');
    const totals = page.getByRole('complementary', { name: 'Totals' });
    // 10 x 60 = 600. GST 18 % = 108.
    await expect(totals).toContainText('600.00');
    await expect(totals).toContainText('54.00');
    await expect(totals).toContainText('708.00');
    await saveAndPost(page);
    await page.goto('/purchase/bills');
    await expect(row(main(page), 'Bharat Supply', '708.00')).toBeVisible();
  });

  test('a bill needs the supplier\'s bill number', async ({ page }) => {
    await page.goto('/purchase/bills/new');
    await pick(main(page), 'Supplier', 'Bharat Supply');
    await addLine(page, 1, 'Pen', '1');
    await press(main(page), 'Save and post');
    await expect(main(page).getByRole('textbox', { name: 'Supplier bill no.', exact: true })).toHaveAttribute('aria-invalid', 'true');
  });

  test('a posted bill puts goods into stock and shows what you owe', async ({ page }) => {
    const other = await company.supplier('Second Supplier');
    const mug = await company.item('Mug');
    await company.bill(other.id, mug.id, '25', '40');
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Mug')).toContainText('25');
    await page.goto('/outstanding/payables');
    await expect(row(main(page), 'Second Supplier')).toContainText('1,000.00');
  });

  test('purchase order, issued, then made into a bill', async ({ page }) => {
    await page.goto('/purchase/orders/new');
    await pick(main(page), 'Supplier', 'Bharat Supply');
    await addLine(page, 1, 'Pen', '20');
    await saveAndIssue(page);
    await press(main(page), 'Create bill');
    // The window offers what is still to be billed.
    await expect(page.getByRole('dialog').getByRole('textbox', { name: /Quantity to bill, line 1/ })).toHaveValue(/^20/);
    await press(page.getByRole('dialog'), 'Create bill draft');
    await press(main(page), 'Edit');
    await type(main(page), 'Supplier bill no.', 'BS-202');
    await saveAndPost(page);
    await expect(main(page)).toContainText('1,416.00');
  });

  test('debit note for goods sent back', async ({ page }) => {
    const bill = await company.bill(supplier, pen, '10', '60');
    await page.goto(`/purchase/bills/${bill.id}`);
    await fromMore(page, 'Create debit note');
    await press(page.getByRole('dialog'), 'Create draft');
    await press(main(page), 'Edit');
    await type(main(page), /return quantity/i, '5');
    await type(main(page), 'Reason', 'Wrong colour');
    await press(main(page), 'Save draft');
    await press(main(page), 'Post');
    await confirm(page, /^Post/);
    await page.goto('/purchase/debit-notes');
    await expect(row(main(page), 'Bharat Supply')).toContainText('354.00');
  });

  test('cancel a posted bill with a reason', async ({ page }) => {
    const bill = await company.bill(supplier, pen, '3', '60');
    await page.goto(`/purchase/bills/${bill.id}`);
    await fromMore(page, 'Cancel bill');
    await page.getByRole('dialog').getByRole('textbox').fill('Entered twice');
    await confirm(page, 'Cancel bill');
    await expect(main(page).getByText('Cancelled', { exact: true }).first()).toBeVisible();
  });
});
