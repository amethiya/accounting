import { addLine, confirm, download, fromMore, main, pick, press, row, saveAndIssue, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Sales', () => {
  let asha = '';
  let pen = '';
  const company = useCompany({ features: ['sales_orders', 'delivery_challans', 'recurring_invoices'] }, async (c) => {
    asha = (await c.customer('Asha Stores')).id;
    await c.customer('Delhi Traders', { stateCode: '07' });
    pen = (await c.item('Pen', { saleRate: '100', openingStock: '500', openingStockRate: '60' })).id;
    await c.item('Mug', { saleRate: '200' });
  });

  test('make and post an invoice: CGST and SGST are right @quick', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '10');
    await addLine(page, 2, 'Mug', '1');
    const totals = page.getByRole('complementary', { name: 'Totals' });
    // 10 x 100 + 1 x 200 = 1,200. GST 18 % = 216: half CGST, half SGST.
    await expect(totals).toContainText('1,200.00');
    await expect(totals).toContainText('CGST');
    await expect(totals).toContainText('108.00');
    await expect(totals).toContainText('1,416.00');
    await saveAndPost(page);
    await expect(main(page).getByRole('heading', { level: 1 })).toContainText('INV/');
    await page.goto('/sales/invoices');
    await expect(row(main(page), 'Asha Stores', '1,416.00')).toBeVisible();
  });

  test('posting an invoice takes the goods out of stock and adds what the customer owes', async ({ page }) => {
    const stockOfPen = async () => Number((await company.get('/inventory/stock?pageSize=100')).items.find((i: { itemId: string }) => i.itemId === pen).quantity);
    const before = await stockOfPen();
    await company.customer('New Buyer');
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'New Buyer');
    await addLine(page, 1, 'Pen', '15');
    await saveAndPost(page);
    expect(await stockOfPen()).toBe(before - 15);
    await page.goto('/outstanding/receivables');
    await expect(row(main(page), 'New Buyer')).toContainText('1,770.00');
  });

  test('a customer in another state is charged IGST', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Delhi Traders');
    await addLine(page, 1, 'Pen', '5');
    const totals = page.getByRole('complementary', { name: 'Totals' });
    await expect(totals).toContainText('IGST');
    await expect(totals).toContainText('90.00');
    await expect(totals).not.toContainText('CGST');
  });

  test('an invoice without a customer is not saved', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await addLine(page, 1, 'Pen', '5');
    await press(main(page), 'Save and post');
    await expect(main(page).getByRole('combobox', { name: 'Customer', exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/invoices\/new/);
  });

  test('save a draft, then change it', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '1');
    await press(main(page), 'Save draft');
    await expect(main(page).getByText('Draft saved.')).toBeVisible();
    await press(main(page), 'Edit');
    await type(main(page), 'Quantity, line 1', '3');
    await press(main(page), 'Save draft');
    await expect(main(page).getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
    await expect(main(page)).toContainText('₹354.00');
  });

  test('download an invoice as a PDF', async ({ page }) => {
    const made = await company.invoice(asha, pen, '2', '100');
    await page.goto(`/sales/invoices/${made.id}`);
    await press(main(page), /^Print/);
    const file = await download(page, () => page.getByRole('button', { name: 'Download' }).or(page.getByRole('menuitem', { name: 'Download' })).last().click());
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  });

  test('cancel a posted invoice with a reason', async ({ page }) => {
    const made = await company.invoice(asha, pen, '4', '100');
    await page.goto(`/sales/invoices/${made.id}`);
    await fromMore(page, 'Cancel');
    await type(page.getByRole('dialog'), 'Reason for cancelling', 'Typed twice');
    await confirm(page, 'Cancel invoice');
    await expect(main(page).getByText('Cancelled', { exact: true }).first()).toBeVisible();
  });

  test('credit note for goods that came back', async ({ page }) => {
    const made = await company.invoice(asha, pen, '6', '100');
    await page.goto(`/sales/invoices/${made.id}`);
    await fromMore(page, 'Create credit note');
    await press(page.getByRole('dialog'), 'Create draft');
    await type(main(page), 'Return quantity, invoice line 1', '2');
    await type(main(page), 'Reason', 'Two were broken');
    await expect(page.getByRole('complementary', { name: 'Totals' })).toContainText('236.00');
    await press(main(page), 'Save draft');
    await press(main(page), 'Post');
    await confirm(page, /^Post/);
    await expect(main(page).getByText('Posted', { exact: true }).first()).toBeVisible();
    await page.goto(`/sales/invoices/${made.id}`);
    // 708 billed, 236 taken back.
    await expect(main(page)).toContainText('472.00');
  });

  test('quotation, issued, then made into an invoice', async ({ page }) => {
    await page.goto('/sales/quotations/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '7');
    await saveAndIssue(page);
    await expect(main(page)).toContainText('826.00');
    await press(main(page), 'Convert to invoice');
    await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Quantity to convert, line 1' })).toHaveValue(/^7/);
    await press(page.getByRole('dialog'), 'Create invoice');
    await expect(page).toHaveURL(/\/sales\/invoices\/[0-9a-f-]{36}/);
    await expect(main(page)).toContainText('826.00');
  });

  for (const [kind, title] of [['orders', 'sales order'], ['challans', 'delivery challan']] as const) {
    test(`make and issue a ${title}`, async ({ page }) => {
      await page.goto(`/sales/${kind}/new`);
      await pick(main(page), 'Customer', 'Asha Stores');
      await addLine(page, 1, 'Pen', '9');
      await saveAndIssue(page);
      await page.goto(`/sales/${kind}`);
      await expect(row(main(page), 'Asha Stores')).toBeVisible();
    });
  }

  test('a repeating invoice makes a draft when it is run', async ({ page }) => {
    await page.goto('/sales/recurring/new');
    await type(main(page), 'Name', 'Monthly pens');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Pen', '12');
    await press(main(page), 'Save recurring invoice');
    await expect(main(page).getByText('0 invoices created so far')).toBeVisible();
    await press(main(page), 'Run now');
    await expect(main(page).getByText('1 draft created')).toBeVisible();
    await expect(main(page).getByText('1 invoice created so far')).toBeVisible();
  });

  test('share an invoice by link: the customer opens it without signing in', async ({ page, browser }) => {
    const made = await company.invoice(asha, pen, '8', '100');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`/sales/invoices/${made.id}`);
    await press(main(page), 'Share');
    await press(page.getByRole('dialog'), 'Copy link');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('/shared/invoice');
    const link = (await page.evaluate(() => navigator.clipboard.readText())).match(/https?:\/\/\S+/)![0];
    const customer = await (await browser.newContext()).newPage();
    await customer.goto(link);
    await expect(customer.getByText('944.00').first()).toBeVisible();
    await expect(customer.getByText(made.number).first()).toBeVisible();
    await customer.context().close();
  });
});
