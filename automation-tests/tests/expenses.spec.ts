import { confirm, main, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Expenses', () => {
  useCompany({ features: ['recurring_expenses'] });

  test('record an expense paid in cash @quick', async ({ page }) => {
    await page.goto('/expenses/new');
    await pick(main(page), 'Category, line 1', 'Rent');
    await type(main(page), 'Amount, line 1', '5000');
    await saveAndPost(page);
    await expect(main(page)).toContainText('₹5,000.00');
    await page.goto('/expenses/list');
    await expect(row(main(page), '5,000.00')).toBeVisible();
  });

  test('an expense without an amount is not saved', async ({ page }) => {
    await page.goto('/expenses/new');
    await pick(main(page), 'Category, line 1', 'Rent');
    await press(main(page), 'Save and post');
    await expect(main(page).getByRole('textbox', { name: 'Amount, line 1', exact: true })).toHaveAttribute('aria-invalid', 'true');
  });

  test('cancel a posted expense', async ({ page }) => {
    await page.goto('/expenses/new');
    await pick(main(page), 'Category, line 1', 'Rent');
    await type(main(page), 'Amount, line 1', '321');
    await saveAndPost(page);
    await press(main(page), 'Cancel expense');
    await page.getByRole('dialog').getByRole('textbox').fill('Entered by mistake');
    await confirm(page, 'Cancel expense');
    await expect(main(page).getByText('Cancelled', { exact: true }).first()).toBeVisible();
  });

  test('a repeating expense makes a draft when it is run', async ({ page }) => {
    await page.goto('/expenses/recurring/new');
    await type(main(page), 'Name', 'Shop rent');
    await pick(main(page), 'Category, line 1', 'Rent');
    await type(main(page), 'Amount, line 1', '9000');
    await press(main(page), 'Save recurring expense');
    await press(main(page), 'Run now');
    await expect(main(page).getByText('1 draft created')).toBeVisible();
  });
});
