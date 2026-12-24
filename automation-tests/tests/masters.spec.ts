import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Customers, suppliers, items and other lists', () => {
  const company = useCompany({ features: ['multi_godown'] });

  test('add a customer and find it in the list @quick', async ({ page }) => {
    await page.goto('/masters/customers');
    const form = await openWindow(page, 'New customer');
    await fillIn(form, { Name: 'Asha Stores', GSTIN: '27AAPFU0939F1ZV', City: 'Pune', Phone: '9820011111', 'Credit days': '30' });
    await finish(form);
    await main(page).getByRole('searchbox').fill('asha');
    await expect(row(main(page), 'Asha Stores', '27AAPFU0939F1ZV')).toContainText('Maharashtra');
  });

  test('a customer without a name or with a wrong GSTIN is refused', async ({ page }) => {
    await page.goto('/masters/customers');
    const form = await openWindow(page, 'New customer');
    await type(form, 'GSTIN', '27WRONG');
    await press(form, 'Save');
    await expect(form.getByRole('textbox', { name: 'Name', exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByRole('textbox', { name: 'GSTIN' })).toHaveAttribute('aria-invalid', 'true');
    await expect(form).toBeVisible();
  });

  test('change a customer, then switch it off', async ({ page }) => {
    await company.customer('Old Name Traders');
    await page.goto('/masters/customers');
    await main(page).getByRole('cell', { name: 'Old Name Traders' }).click();
    await press(page.getByRole('dialog'), 'Edit');
    await type(page.getByRole('dialog'), 'Name', 'New Name Traders');
    await press(page.getByRole('dialog'), 'Save');
    await expect(page.getByRole('heading', { name: 'Edit customer' })).toBeHidden();
    await page.goto('/masters/customers');
    await main(page).getByRole('cell', { name: 'New Name Traders' }).click();
    await press(page.getByRole('dialog'), 'Deactivate');
    await press(page.getByRole('alertdialog'), 'Deactivate');
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await page.goto('/masters/customers');
    await expect(row(main(page), 'New Name Traders')).toContainText('Inactive');
  });

  test('add a supplier', async ({ page }) => {
    await page.goto('/masters/suppliers');
    const form = await openWindow(page, 'New supplier');
    await fillIn(form, { Name: 'Bharat Supply', 'Credit days': '15' });
    await pick(form, 'State', 'Gujarat');
    await finish(form);
    await expect(row(main(page), 'Bharat Supply')).toContainText('Gujarat');
  });

  test('add an item with a GST rate and opening stock', async ({ page }) => {
    await page.goto('/masters/items');
    const form = await openWindow(page, 'New item');
    await fillIn(form, { Name: 'Steel Bottle', 'HSN code': '732393', 'Sale rate': '250', 'Purchase rate': '150', 'Opening stock': '20', 'Opening stock rate': '150' });
    await pick(form, 'Unit', 'NOS');
    await pick(form, 'GST rate', '18%');
    await finish(form);
    await expect(row(main(page), 'Steel Bottle')).toContainText('732393');
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Steel Bottle')).toContainText('20');
  });

  test('add a ledger under a group', async ({ page }) => {
    await page.goto('/masters/ledgers');
    const form = await openWindow(page, 'New ledger');
    await type(form, 'Name', 'Office Rent');
    await pick(form, 'Group', 'Indirect Expenses');
    await finish(form);
    await main(page).getByRole('searchbox').fill('Office Rent');
    await expect(row(main(page), 'Office Rent')).toContainText('Indirect Expenses');
  });

  test('add a ledger group', async ({ page }) => {
    await page.goto('/masters/ledger-groups');
    const form = await openWindow(page, 'New ledger group');
    await type(form, 'Name', 'Branch Assets');
    await finish(form);
    await expect(main(page).getByText('Branch Assets')).toBeVisible();
  });

  test('add a bank account, which also makes its ledger', async ({ page }) => {
    await page.goto('/masters/bank-accounts');
    const form = await openWindow(page, 'New bank account');
    await fillIn(form, { Name: 'HDFC Current', 'Bank name': 'HDFC Bank', 'Account number': '50100012345678', IFSC: 'HDFC0001234' });
    await finish(form);
    await expect(row(main(page), 'HDFC Current')).toBeVisible();
    expect(await company.ledgerId('HDFC Current')).toBeTruthy();
  });

  const simple: { name: string; address: string; button: string; values: Record<string, string>; shows: string }[] = [
    { name: 'a tax rate', address: '/masters/tax-rates', button: 'New tax rate', values: { Name: 'Special 7.5%', Rate: '7.5' }, shows: 'Special 7.5%' },
    { name: 'an HSN code', address: '/masters/hsn-codes', button: 'New HSN/SAC code', values: { Code: '94036000', Description: 'Wooden furniture' }, shows: '94036000' },
    { name: 'a cost centre', address: '/masters/cost-centres', button: 'New cost centre', values: { Name: 'Pune branch' }, shows: 'Pune branch' },
    { name: 'a godown', address: '/inventory/godowns', button: 'New godown', values: { Name: 'Nashik store' }, shows: 'Nashik store' },
  ];
  for (const one of simple) {
    test(`add ${one.name}`, async ({ page }) => {
      await page.goto(one.address);
      const form = await openWindow(page, one.button);
      await fillIn(form, one.values);
      await finish(form);
      await expect(row(main(page), one.shows)).toBeVisible();
    });
  }

  test('add an expense category', async ({ page }) => {
    await page.goto('/masters/expense-categories');
    const form = await openWindow(page, 'New expense category');
    await type(form, 'Name', 'Tea and snacks');
    await pick(form, 'Linked ledger', 'Rent');
    await finish(form);
    await expect(row(main(page), 'Tea and snacks')).toBeVisible();
  });
});
