import { readFile } from 'node:fs/promises';

import { confirm, download, main, pick, press, row, type } from '../support/screen.ts';
import { demoUser, expect, test, useCompany } from '../support/test.ts';

/**
 * E-invoices and e-way bills, by file and with the direct connection. The connection is in practice mode here:
 * nothing goes to the government, and every number must be marked as practice.
 */
test.describe.configure({ mode: 'serial' });
test.describe('E-invoices and e-way bills', () => {
  let numbers: string[] = [];
  useCompany({}, async (c) => {
    const pump = await c.item('Water pump', { hsnCode: '84137010' });
    const buyer = await c.customer('Registered Shop', { gstin: '27AAACR5055K1Z7', addressLine1: 'Plot 5, MIDC', city: 'Pune', pincode: '411026' });
    const noAddress = await c.customer('Shop Without Address', { gstin: '27AABCT1332L1ZU' });
    const walkIn = await c.customer('Walk-in Buyer');
    numbers = [];
    for (const quantity of ['100', '2']) numbers.push((await c.invoice(buyer.id, pump.id, quantity, '1000')).number);
    numbers.push((await c.invoice(noAddress.id, pump.id, '3', '1000')).number);
    await c.invoice(walkIn.id, pump.id, '1', '1000');
    await c.post('/gst/eway-bills/places', { name: 'Main godown', address: '12 Market Road', place: 'Pune', pincode: '411001', stateCode: '27', registered: true, isDefault: true });
  });

  test('set up: from the switched-off page to the list of what is still to do @quick', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await expect(main(page)).toContainText('E-invoices are switched off for this company');
    await press(main(page), 'Set up');
    await main(page).getByRole('checkbox', { name: /Yes, we make e-invoices/ }).check();
    await press(main(page), 'Save');
    await main(page).getByRole('radio', { name: 'Invoices', exact: true }).click();
    await expect(row(main(page), numbers[0]!)).toContainText('Registered Shop');
    await expect(row(main(page), numbers[1]!)).toBeVisible();
    // A walk-in buyer has no GSTIN, so that sale is not reported one by one.
    await expect(main(page)).not.toContainText('Walk-in Buyer');
  });

  test('says what is missing, and is ready once it is filled in', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await expect(row(main(page), numbers[2]!)).toContainText('Something to fix');
    await row(main(page), numbers[2]!).getByText('Shop Without Address').click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText("The buyer's address, city or PIN code is missing. Fill it in below.");
    await type(drawer, /^Address/, '7 Station Road');
    await type(drawer, /^City or town/, 'Nashik');
    await type(drawer, /^PIN code/, '422001');
    await press(drawer, 'Save details');
    await expect(drawer).toContainText('Now make the e-invoice');
    await expect(page.getByText('Details saved', { exact: true })).toBeVisible();
    await press(drawer, 'Cancel');
    await expect(drawer).toBeHidden();
    await expect(row(main(page), numbers[2]!)).not.toContainText('Something to fix');
  });

  test('by file: the file has the invoice in the government layout', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await main(page).getByRole('checkbox', { name: `Choose ${numbers[1]}` }).check();
    const file = await download(page, () => press(main(page), 'Download file'));
    const [invoice] = JSON.parse(await readFile(await file.path(), 'utf8'));
    expect(invoice).toMatchObject({ Version: '1.1', TranDtls: { SupTyp: 'B2B' }, DocDtls: { Typ: 'INV', No: numbers[1] }, SellerDtls: { Gstin: '27AAPFU0939F1ZV' }, BuyerDtls: { Gstin: '27AAACR5055K1Z7', Pin: 411026 } });
    expect(invoice.ValDtls).toMatchObject({ AssVal: 2000, CgstVal: 180, SgstVal: 180, TotInvVal: 2360 });
    await expect(row(main(page), numbers[1]!)).toContainText('File downloaded');
  });

  test('type the number from the government site by hand', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await row(main(page), numbers[1]!).getByText('Registered Shop').click();
    const drawer = page.getByRole('dialog');
    await type(drawer, /IRN/, 'a1'.repeat(32));
    await type(drawer, /Acknowledgement number/, '112010036563310');
    await press(drawer, 'Save number');
    await expect(drawer).toContainText('a1'.repeat(32));
    await expect(drawer).toContainText('Missing');
  });

  test('the admin switches practice on, and the company then uses it', async ({ page, openAs }) => {
    const admin = await openAs(demoUser('platform-admin'), 'admin');
    await admin.goto('/gst-connection');
    await expect(main(admin).getByRole('heading', { level: 1 })).toHaveText('E-invoice connection');
    await expect(main(admin).getByText('Start here')).toBeVisible();
    if (await main(admin).getByRole('button', { name: 'Switch on', exact: true }).isVisible()) {
      await press(main(admin), 'Switch on');
      await confirm(admin, 'Switch on');
    }
    await expect(main(admin)).toContainText('On, practice only');

    await page.goto('/gst/einvoices');
    await main(page).getByRole('radio', { name: 'Set up' }).click();
    await press(main(page), 'Switch on');
    await expect(page.getByRole('alertdialog')).toContainText('practice mode');
    await confirm(page, 'Switch on');
    await expect(main(page)).toContainText('Practice mode: nothing is sent to the government');
  });

  test('get a number in one click, and see it on the printed invoice', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await main(page).getByRole('checkbox', { name: `Choose ${numbers[0]}` }).check();
    await press(main(page), 'Get numbers now');
    await expect(page.getByText('1 number saved').first()).toBeVisible();
    await main(page).getByRole('radio', { name: /^Done/ }).click();
    await expect(row(main(page), numbers[0]!)).toContainText('Practice');
    await row(main(page), numbers[0]!).getByText('Registered Shop').click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('PRACTICE-');
    await expect(drawer).toContainText('This is a practice number, not a government one');
  });

  test('the e-way bill waits for the e-invoice, gets its number, and changes trucks', async ({ page }) => {
    await page.goto('/gst/eway-bills');
    await row(main(page), numbers[0]!).getByText('Registered Shop').click();
    const drawer = page.getByRole('dialog');
    await type(drawer, /Distance in km/, '18');
    await type(drawer, /Vehicle number/, 'MH12AB1234');
    await press(drawer, 'Save details');
    await press(drawer, 'Get number now');
    await expect(drawer).toContainText('PRACTICE-');
    await expect(drawer).toContainText('This is a practice number, not a government one');
    await press(drawer, 'Change vehicle');
    await type(drawer, /Vehicle number/, 'MH14XY9999');
    await pick(drawer, /Why another vehicle/, 'The vehicle broke down');
    await type(drawer, /In a few words/, 'Engine failed near Talegaon');
    await press(drawer, 'Save vehicle');
    await expect(drawer).toContainText('MH14XY9999');
  });

  test('practice numbers can be removed again, and leave nothing behind', async ({ page }) => {
    await page.goto('/gst/einvoices');
    await main(page).getByRole('radio', { name: /^Done/ }).click();
    await row(main(page), numbers[0]!).getByText('Registered Shop').click();
    await press(page.getByRole('dialog'), 'Remove practice number');
    const remove = async () => {
      const question = page.getByRole('dialog', { name: /^Remove this practice number/ });
      await type(question, 'Reason', 'Only trying it out');
      await press(question, 'Remove practice number');
      return question;
    };
    await expect(await remove()).toBeHidden();

    await page.goto('/gst/eway-bills?status=done');
    await row(main(page), numbers[0]!).getByText('Registered Shop').click();
    await press(page.getByRole('dialog'), 'Remove practice number');
    await expect(await remove()).toBeHidden();
    // The invoice can still get its real number.
    await page.goto('/gst/einvoices');
    await expect(row(main(page), numbers[0]!)).toContainText('To do');
  });
});
