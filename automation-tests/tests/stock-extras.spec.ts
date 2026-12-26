import type { Json } from '../support/api.ts';
import { confirm, finish, main, openWindow, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Two units, free goods, barcodes, packing and counting', () => {
  test.describe.configure({ mode: 'serial' });
  const company = useCompany({ features: ['inventory', 'second_units', 'free_quantity', 'barcodes', 'packing_material'] }, async (c) => {
    await c.customer('Asha Stores');
    await c.supplier('Bharat Supply');
    await c.item('Carton', { openingStock: '50', openingStockRate: '10' });
    await c.item('Chair', { openingStock: '5', openingStockRate: '900', saleRate: '1500' });
  });
  const stockOf = async (name: string) => Number((await company.get('/inventory/stock')).items.find((r: Json) => r.name === name).quantity);

  test('an item with a group, a barcode, a second unit and an offer', async ({ page }) => {
    await page.goto('/masters/item-groups');
    const group = await openWindow(page, 'New group or category');
    await type(group, 'Name', 'Snacks');
    await finish(group);
    await expect(row(main(page), 'Snacks')).toBeVisible();

    await page.goto('/masters/items');
    const form = await openWindow(page, 'New item');
    await type(form, 'Name', 'Biscuit');
    await pick(form, 'Unit', 'PCS');
    await type(form, 'HSN code', '190531');
    await type(form, 'Sale rate', '10');
    await pick(form, 'GST rate', '18');
    await type(form, 'Opening stock', '240');
    await type(form, 'Opening stock rate', '6');
    await type(form, 'Short name', 'BIS');
    await pick(form, 'Group', 'Snacks');
    await type(form, 'Barcode', '8901234567894');
    await pick(form, 'Second unit', 'BOX');
    await type(form, 'How many in one', '12');
    await type(form, 'Offer: buy', '10');
    await type(form, 'Offer: get free', '1');
    await finish(form);
    await expect(row(main(page), 'Biscuit')).toBeVisible();
  });

  test('sell by box with the offer: the free goods leave stock and are not charged', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await pick(main(page), 'Item, line 1', 'Biscuit');
    await pick(main(page), 'Unit, line 1', 'BOX');
    await expect(main(page).getByRole('textbox', { name: 'Rate, line 1', exact: true })).toHaveValue('120');
    await type(main(page), 'Quantity, line 1', '10');
    await expect(main(page).getByRole('textbox', { name: 'Free quantity, line 1', exact: true })).toHaveValue('1');
    await saveAndPost(page);
    await expect(main(page)).toContainText('₹1,416.00');
    await expect(main(page)).toContainText('+ 1 free');
    // 11 boxes of 12 left the 240 pieces.
    expect(await stockOf('Biscuit')).toBe(108);
  });

  test('a scanned packet fills the invoice', async ({ page }) => {
    await page.goto('/sales/invoices/new');
    const scan = main(page).getByRole('textbox', { name: /scan/i });
    await scan.fill('8901234567894');
    await scan.press('Enter');
    await expect(main(page).getByRole('combobox', { name: 'Item, line 1', exact: true })).toHaveValue(/Biscuit/);
    await scan.fill('8901234567894');
    await scan.press('Enter');
    await expect(main(page).getByRole('textbox', { name: 'Quantity, line 1', exact: true })).toHaveValue('2');
    await scan.fill('0000');
    await scan.press('Enter');
    await expect(main(page)).toContainText('0000');
  });

  test('labels: give an item a number and see it on the sheet', async ({ page }) => {
    await page.goto('/inventory/barcodes');
    await pick(main(page), 'Add an item', 'Chair');
    await press(main(page), 'Give them numbers');
    await expect(main(page)).toContainText(/29\d{11}/);
    await type(main(page), 'How many labels: Chair', '3');
    await expect(main(page).getByRole('button', { name: 'Print 3 labels' })).toBeEnabled();
  });

  test('the packing leaves stock with the sale', async ({ page }) => {
    await page.goto('/inventory/packing');
    await press(main(page), 'Add an item');
    await pick(main(page), 'Which item is packed?', 'Chair');
    const setup = page.getByRole('dialog', { name: 'Packing for Chair' });
    await pick(setup, /Material/, 'Carton');
    await setup.getByRole('textbox', { name: /How much/ }).fill('2');
    await finish(setup);
    await expect(row(main(page), 'Chair')).toContainText('2 Carton');

    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await pick(main(page), 'Item, line 1', 'Chair');
    await type(main(page), 'Quantity, line 1', '2');
    await saveAndPost(page);
    expect(await stockOf('Carton')).toBe(46);
    await page.goto('/inventory/packing');
    await main(page).getByRole('radio', { name: 'How much was used' }).click();
    await expect(row(main(page), 'Carton')).toContainText('4');
  });

  test('count the shelves and correct the difference', async ({ page }) => {
    await page.goto('/inventory/counts');
    await finish(await openWindow(page, 'New counting sheet'), 'Start counting');
    await expect(main(page)).toContainText('0 of 3 items counted');
    // What the books say stays hidden, so people count and do not copy.
    await expect(main(page).getByRole('columnheader', { name: 'In the books' })).toHaveCount(0);
    const count = async (item: string, quantity: string) => {
      const box = main(page).getByRole('textbox', { name: `Counted: ${item}` });
      await box.fill(quantity);
      await box.press('Enter');
    };
    await count('Biscuit', '100');
    await count('Carton', '46');
    await count('Chair', '3');
    await expect(main(page)).toContainText('3 of 3 items counted');
    await main(page).getByText('Show what the books say').click();
    await expect(row(main(page), 'Biscuit')).toContainText('-8');
    await expect(row(main(page), 'Carton')).toContainText('Matches');
    await press(main(page), 'Finish counting');
    await confirm(page, 'Finish counting');
    await main(page).getByRole('link', { name: 'Open the stock adjustment' }).click();
    await expect(main(page)).toContainText('Biscuit');
    await press(main(page), 'Post');
    await confirm(page, /^Post/);
    await expect.poll(() => stockOf('Biscuit')).toBe(100);
  });

  test('one item with its own value method', async ({ page }) => {
    // The method can change only while the item has not moved in that year.
    const sofa = await company.item('Sofa');
    await page.goto(`/inventory/stock/${sofa.id}`);
    const method = main(page).getByRole('combobox', { name: /Valuation method/ }).first();
    await expect(method).toContainText('Same as the company');
    await method.click();
    await page.getByRole('option', { name: /FIFO|First in/ }).last().click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).last().getByRole('button').last().click();
    await expect(method).not.toContainText('Same as the company');
    await page.goto(`/inventory/stock/${sofa.id}`);
    await expect(method).toContainText(/FIFO|First in/);
  });
});
