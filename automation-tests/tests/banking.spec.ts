import { confirm, fromMore, main, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Banking', () => {
  let item = '';
  const company = useCompany({}, async (c) => {
    await c.bank();
    item = (await c.item('Pen', { openingStock: '500', openingStockRate: '60' })).id;
  });

  test('receive money against an invoice: the invoice becomes paid @quick', async ({ page }) => {
    const customer = await company.customer('Asha Stores');
    const invoice = await company.invoice(customer.id, item, '10', '100');
    await page.goto(`/sales/invoices/${invoice.id}`);
    await press(main(page), 'Record receipt');
    await expect(main(page).getByRole('textbox', { name: 'Amount', exact: true })).toHaveValue('1180.00');
    await saveAndPost(page);
    await page.goto(`/sales/invoices/${invoice.id}`);
    await expect(main(page).getByText('Paid', { exact: true }).first()).toBeVisible();
    await expect(main(page)).toContainText('₹0.00');
  });

  test('part payment: oldest invoice first, and the rest stays unpaid', async ({ page }) => {
    const customer = await company.customer('Part Payer');
    const invoice = await company.invoice(customer.id, item, '10', '100');
    await page.goto('/banking/receipts/new');
    await pick(main(page), 'Received from', 'Part Payer');
    await type(main(page), 'Amount', '500');
    await press(main(page), 'Allocate oldest first');
    await expect(main(page).getByRole('textbox', { name: `Amount to allocate to ${invoice.number}` })).toHaveValue('500.00');
    await saveAndPost(page);
    await page.goto(`/sales/invoices/${invoice.id}`);
    await expect(main(page)).toContainText('₹680.00');
    await expect(main(page).getByText(/partly paid|part paid/i).first()).toBeVisible();
  });

  test('pay a supplier\'s bill', async ({ page }) => {
    const supplier = await company.supplier('Bharat Supply');
    const bill = await company.bill(supplier.id, item, '10', '60');
    await page.goto(`/purchase/bills/${bill.id}`);
    await press(main(page), 'Record payment');
    await saveAndPost(page);
    await page.goto('/banking/payments');
    await expect(row(main(page), 'Bharat Supply', '600.00')).toBeVisible();
    await page.goto(`/purchase/bills/${bill.id}`);
    await expect(main(page).getByText('Paid', { exact: true }).first()).toBeVisible();
  });

  test('move cash to the bank', async ({ page }) => {
    await page.goto('/banking/contras/new');
    await pick(main(page), /^From/, 'Cash');
    await pick(main(page), /^To/, 'City Bank');
    await type(main(page), 'Amount', '250');
    await saveAndPost(page);
    await page.goto('/banking/contras');
    await expect(row(main(page), 'CV/')).toContainText('250.00');
    await page.goto('/reports/bank-book');
    await pick(main(page), 'Bank account', 'City Bank');
    await expect(main(page)).toContainText('250.00');
  });

  test('a cheque is listed, and can be marked as bounced', async ({ page }) => {
    const customer = await company.customer('Cheque Customer');
    const invoice = await company.invoice(customer.id, item, '1', '100');
    await page.goto(`/sales/invoices/${invoice.id}`);
    await press(main(page), 'Record receipt');
    await main(page).getByRole('radio', { name: 'Cheque' }).click();
    await type(main(page), /cheque (no|number)/i, '000123');
    await saveAndPost(page);
    await page.goto('/banking/cheques');
    await expect(row(main(page), 'Cheque Customer')).toContainText('000123');
    await row(main(page), 'Cheque Customer').getByRole('button', { name: /bounce/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('money without an invoice waits "on account"', async ({ page }) => {
    await company.customer('Advance Giver');
    await page.goto('/banking/receipts/new');
    await pick(main(page), 'Received from', 'Advance Giver');
    await type(main(page), 'Amount', '900');
    await saveAndPost(page);
    await page.goto('/banking/on-account');
    await expect(row(main(page), 'Advance Giver')).toContainText('900.00');
  });

  test('undo a receipt', async ({ page }) => {
    const customer = await company.customer('Undo Customer');
    const invoice = await company.invoice(customer.id, item, '1', '100');
    await page.goto(`/sales/invoices/${invoice.id}`);
    await press(main(page), 'Record receipt');
    await saveAndPost(page);
    await page.goto('/banking/receipts');
    await main(page).getByRole('cell', { name: 'Undo Customer' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Receipt');
    await fromMore(page, /void|cancel/i);
    await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('textbox').fill('Wrong customer');
    await confirm(page, /^(Void|Cancel r)/);
    await page.goto(`/sales/invoices/${invoice.id}`);
    await expect(main(page).getByText('Unpaid').first()).toBeVisible();
  });

  test('bank matching page shows the account and its entries', async ({ page }) => {
    await page.goto('/banking/reconciliation');
    await main(page).getByRole('link', { name: 'Reconcile', exact: true }).first().click();
    await expect(page).toHaveURL(/reconciliation\/[0-9a-f-]{36}/);
    await expect(main(page)).toContainText('City Bank');
  });
});
