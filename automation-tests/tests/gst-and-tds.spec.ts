import { confirm, download, finish, main, pick, press, row, type } from '../support/screen.ts';
import { today } from '../support/company.ts';
import { expect, test, useCompany } from '../support/test.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const thisMonth = MONTHS[Number(today().slice(5, 7)) - 1]!;

test.describe('GST and TDS', () => {
  // Sales: 1,000 + 180 GST to a registered shop, and 500 + 90 GST to a walk-in customer. Purchase: 1,200 + 216 GST.
  useCompany({}, async (c) => {
    const pen = await c.item('Pen');
    const registered = await c.customer('Registered Shop', { gstin: '27AAACR5055K1Z7' });
    const walkIn = await c.customer('Walk-in Buyer');
    const supplier = await c.supplier('Bharat Supply', { gstin: '27AABCT1332L1ZU' });
    await c.invoice(registered.id, pen.id, '10', '100');
    await c.invoice(walkIn.id, pen.id, '5', '100');
    await c.bill(supplier.id, pen.id, '20', '60');
  });

  test('GSTR-1: each sale is in the right section @quick', async ({ page }) => {
    await page.goto('/gst/gstr1');
    await press(main(page), thisMonth);
    await expect(main(page).getByRole('radio', { name: 'B2B invoices (1)' })).toBeVisible();
    await expect(row(main(page), 'Registered Shop')).toContainText('1,000.00');
    await main(page).getByRole('radio', { name: /^B2C small/ }).click();
    await expect(main(page)).toContainText('500.00');
  });

  test('GSTR-3B: tax on sales, credit on purchases and cash to pay', async ({ page }) => {
    await page.goto('/gst/gstr3b');
    await press(main(page), thisMonth);
    // 270 on sales less 216 on purchases leaves 54 to pay.
    await expect(main(page)).toContainText('Tax payable₹270.00');
    await expect(main(page)).toContainText('Credit used₹216.00');
    await expect(main(page)).toContainText('Cash to pay₹54.00');
  });

  test('HSN summary adds up the quantity sold', async ({ page }) => {
    await page.goto('/gst/hsn-summary');
    await press(main(page), thisMonth);
    // Government rules ask for sales to registered shops and to others on separate lines.
    await expect(row(main(page), '940330', 'B2B')).toContainText('₹1,000.00');
    await expect(row(main(page), '940330', 'B2C')).toContainText('₹500.00');
  });

  test('download the GSTR-1 file', async ({ page }) => {
    await page.goto('/gst/gstr1');
    await press(main(page), thisMonth);
    await press(main(page), 'Export');
    const choice = page.getByRole('menuitem').or(page.getByRole('dialog').getByRole('button'));
    await choice.filter({ hasText: 'GST offline tool JSON' }).first().click();
    const file = await download(page, () => press(page.getByRole('alertdialog'), 'Download'));
    expect(file.suggestedFilename()).toMatch(/\.json$/);
  });

  test('mark a return as prepared', async ({ page }) => {
    await page.goto('/gst/gstr1');
    await press(main(page), 'Mark as prepared');
    await expect(main(page).getByRole('region', { name: 'Return status' })).toContainText('Prepared');
    await press(main(page), 'Back to open');
    await confirm(page, 'Back to open');
    await expect(main(page).getByRole('button', { name: 'Mark as prepared' }).first()).toBeVisible();
  });

  test('record tax held back from a supplier', async ({ page }) => {
    await page.goto('/tds');
    await press(main(page), 'Record other tax');
    const form = page.getByRole('dialog');
    await pick(form, 'Party', 'Bharat Supply');
    await pick(form, 'Type', /^Contract work: (?!individual)/);
    await type(form, 'Amount before GST', '50000');
    // 2 % of 50,000 for work done by a company.
    await expect(form).toContainText('₹1,000.00');
    await finish(form, 'Record tax');
    await expect(main(page)).toContainText('₹1,000.00 recorded so far');
  });
});
