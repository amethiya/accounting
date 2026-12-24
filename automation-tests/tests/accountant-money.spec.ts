import { dayFromToday, today, type TestCompany } from '../support/company.ts';
import { addLine, confirm, fillIn, finish, main, openWindow, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

/** Money that was once worked out or shown wrongly. Each test here failed before its fault was fixed. */
test.describe('Figures an accountant relies on', () => {
  let shop: TestCompany;
  useCompany({ features: ['loans'] }, async (c) => {
    shop = c;
    await c.customer('Asha Stores');
    await c.supplier('Kiran Timber', { gstin: '27AAPFU0939F1ZV' });
    await c.item('Pen', { saleRate: '100', openingStock: '500', openingStockRate: '60' });
  });

  test('a service keeps its SAC code, and the invoice prints it', async ({ page }) => {
    await page.goto('/masters/items');
    await openWindow(page, 'New item');
    const form = page.getByRole('dialog', { name: 'New item' });
    await type(form, 'Name', 'Yearly audit');
    await form.getByRole('radio', { name: 'Service' }).click({ force: true });
    await pick(form, 'Unit', 'NOS');
    await form.getByLabel(/^SAC code/).fill('998221');
    await pick(form, /GST rate|Tax rate/, '18');
    await finish(form);
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Yearly audit', '1', '5000');
    await saveAndPost(page);
    await expect(main(page)).toContainText('998221');
    await expect(main(page)).toContainText('₹5,900.00');
  });

  test('a new loan rate changes only the instalments after its date', async ({ page }) => {
    const loan = await shop.post('/loans', { name: 'Van', kind: 'business', principal: '100000.00', annualRate: '12', months: 12, startDate: dayFromToday(-20), firstDueDate: dayFromToday(10), receivedInLedgerId: await shop.ledgerId('Cash') });
    await page.goto(`/loans/list/${loan.id}`);
    const first = main(page).getByRole('row').filter({ hasText: '₹8,885.00' }).first();
    await expect(first).toContainText('₹1,000.00');
    const form = await openWindow(page, 'Change rate');
    await fillIn(form, { 'New rate from': dayFromToday(60), 'Interest per year (%)': '18' });
    await finish(form, /^(Save|Change)/);
    // The first instalment is due before the new rate starts, so it stays the same.
    await expect(row(main(page), '₹7,885.00', '₹1,000.00')).toContainText('₹8,885.00');
    await expect(main(page)).toContainText('18%');
  });

  test('the GST check agrees with the books after a reverse charge bill is returned', async ({ page }) => {
    const supplier = await shop.supplier('Transport Co', { gstin: '27AAACR5055K1Z7' });
    const item = await shop.item('Freight', { itemType: 'service', hsnCode: '996511' });
    const { taxRateId } = await shop.get(`/masters/items/${item.id}`);
    const line = { itemId: item.id, quantity: '2', rate: '500', taxRateId, reverseCharge: true };
    const { document } = await shop.post('/purchase/bills', { supplierId: supplier.id, date: today(), supplierBillNumber: 'R1', lines: [line], post: true, confirmed: true });
    const { document: note } = await shop.post(`/purchase/bills/${document.id}/debit-note`, { kind: 'return', reason: 'Not needed' });
    await shop.post(`/purchase/debit-notes/${note.id}/post`, { expectedVersion: note.version, confirmed: true });
    const working = await shop.get(`/gst/gstr3b?period=${today().slice(0, 7)}`);
    expect(working.booksCheck.filter((r: { difference: string }) => Number(r.difference) !== 0)).toEqual([]);
    await page.goto('/gst/gstr3b');
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await expect(main(page)).not.toContainText(/does not match|do not match/);
  });

  test('the number format in Settings is shown as an example, not as the next number', async ({ page }) => {
    await page.goto('/settings/numbering');
    await expect(main(page).getByText(/^Example/).first()).toBeVisible();
  });

  test('add a customer while writing the invoice', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    const form = await openWindow(page, 'New customer');
    await type(form, 'Name', 'Walk-in Traders');
    await pick(form, /^State/, 'Maharashtra');
    // Nothing of the form may show below the bar with the buttons.
    const bar = await form.getByRole('button', { name: 'Save', exact: true }).boundingBox();
    const window = await form.boundingBox();
    expect(window!.y + window!.height - (bar!.y + bar!.height)).toBeLessThan(40);
    await finish(form);
    await expect(main(page).getByRole('combobox', { name: 'Customer' })).toHaveValue(/Walk-in Traders/);
  });

  test('TCS on scrap: 2 % is added to what the customer owes', async ({ page }) => {
    const buyer = await shop.customer('Scrap Buyer', { pan: 'AABCB1234C' });
    const scrap = await shop.item('Iron scrap', { hsnCode: '720449', openingStock: '100', openingStockRate: '10' });
    await shop.invoice(buyer.id, scrap.id, '10', '1000');
    await page.goto('/tds/parties');
    await main(page).getByRole('radio', { name: /Collected/ }).click({ force: true });
    await pick(row(main(page), 'Scrap Buyer'), /./, /[Ss]crap/);
    await page.goto('/tds');
    await main(page).getByRole('radio', { name: /Collected/ }).click({ force: true });
    const due = row(main(page), 'Scrap Buyer');
    await expect(due).toContainText('₹236.00');
    await press(due, 'Record');
    await finish(page.getByRole('dialog'), 'Record tax');
    await expect(row(main(page), 'Scrap Buyer')).toContainText('To pay');
    // 11,800 for the invoice and 236 tax.
    const owed = await shop.get(`/accounting/ledger-balances?asOf=${today()}&pageSize=200`);
    expect(JSON.stringify(owed.data.find((l: { ledgerName?: string; name?: string }) => (l.ledgerName ?? l.name) === 'Scrap Buyer').balance)).toContain('12036.00');
  });

  test('match the government\'s GSTR-2B file with the bills', async ({ page }) => {
    const supplier = await shop.get('/masters/parties?search=Kiran&pageSize=10');
    const item = await shop.item('Wood');
    await shop.bill((supplier.data ?? supplier.items)[0].id, item.id, '10', '100', { supplierBillNumber: 'KT/101' });
    const [year, month, day] = today().split('-');
    const invoice = (inum: string, txval: number) => ({ inum, typ: 'R', dt: `${day}-${month}-${year}`, val: txval * 1.18, pos: '27', rev: 'N', itcavl: 'Y', items: [{ num: 1, rt: 18, txval, cgst: txval * 0.09, sgst: txval * 0.09, igst: 0, cess: 0 }] });
    const file = { data: { gstin: '27AAPFU0939F1ZV', rtnprd: `${month}${year}`, gendt: `${day}-${month}-${year}`, docdata: { b2b: [{ ctin: '27AAPFU0939F1ZV', trdnm: 'Kiran Timber', supprd: `${month}${year}`, supfildt: `${day}-${month}-${year}`, inv: [invoice('KT/101', 1000), invoice('KT/999', 2000)] }] } } };
    await page.goto('/gst/gstr2b');
    const upload = main(page).locator('input[type=file]');
    if ((await upload.count()) === 0) await press(main(page), 'Upload GSTR-2B');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'gstr2b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await expect(row(main(page), 'KT/101')).toContainText('Matched', { timeout: 30_000 });
    await expect(row(main(page), 'KT/999')).toContainText('Not in books');
  });
});
