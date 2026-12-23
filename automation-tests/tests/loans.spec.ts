import { fillIn, finish, main, openWindow, pick, press, row } from '../support/screen.ts';
import { dayFromToday } from '../support/company.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Loans', () => {
  useCompany({ features: ['loans'] });

  test('add a loan: the monthly instalment is worked out, then pay one @quick', async ({ page }) => {
    await page.goto('/loans/list');
    const form = await openWindow(page, 'Add loan');
    await fillIn(form, { 'Loan name': 'Van loan', 'Amount borrowed': '100000', 'Interest per year (%)': '12', 'Number of monthly instalments': '12', 'Loan date': dayFromToday(-60), 'First instalment on': dayFromToday(-30) });
    await finish(form);
    // 1,00,000 at 12 % a year over 12 months is 8,885 a month, and the first month's interest is 1,000.
    await expect(main(page)).toContainText('₹8,885.00');
    await expect(row(main(page), '₹7,885.00', '₹1,000.00')).toBeVisible();
    await press(main(page), 'Pay instalment');
    await pick(page.getByRole('dialog'), 'Paid from', 'Cash');
    await finish(page.getByRole('dialog'), 'Pay instalment');
    await expect(main(page)).toContainText('₹92,115.00');
    await page.goto('/loans/due');
    await expect(main(page)).toContainText('Van loan');
  });

  test('a loan without an amount is refused', async ({ page }) => {
    await page.goto('/loans/list');
    const form = await openWindow(page, 'Add loan');
    await fillIn(form, { 'Loan name': 'Empty loan' });
    await press(form, 'Save');
    await expect(form.getByRole('textbox', { name: 'Amount borrowed' })).toHaveAttribute('aria-invalid', 'true');
  });
});
