import { finish, main, openWindow, pick, press, row } from '../support/screen.ts';
import { dayFromToday } from '../support/company.ts';
import { expect, readerRuns, test, useCompany } from '../support/test.ts';

const day = (days: number) => dayFromToday(days).split('-').reverse().join('/');

test.describe('Bank statement upload', () => {
  useCompany({}, async (c) => {
    await c.bank('City Bank');
    await c.customer('Asha Stores');
  });

  test.beforeEach(async () => {
    test.skip(!(await readerRuns()), 'The document reader is not installed. See README.md.');
  });

  test('upload a statement: every line is read with the right amount', async ({ page }) => {
    await page.goto('/statement/uploads');
    const form = await openWindow(page, 'Upload statement');
    const file = ['Date,Description,Debit,Credit,Balance', `${day(-3)},NEFT ASHA STORES,,5000.00,5000.00`, `${day(-2)},ATM CASH WITHDRAWAL,1000.00,,4000.00`, `${day(-1)},BANK CHARGES,59.00,,3941.00`].join('\n');
    await form.locator('input[type=file]').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
    await press(form, 'Upload');
    await expect(page.getByRole('dialog', { name: 'statement.csv' })).toContainText('Balances reconcile', { timeout: 60_000 });
    await page.goto('/statement/transactions');
    await expect(row(main(page), 'NEFT ASHA STORES')).toContainText('₹5,000.00');
    await expect(row(main(page), 'ATM CASH WITHDRAWAL')).toContainText('₹1,000.00');
    await expect(row(main(page), 'BANK CHARGES')).toContainText('₹59.00');
  });

  test('put a statement line in the books', async ({ page }) => {
    await page.goto('/statement/transactions');
    await row(main(page), 'NEFT ASHA STORES').getByRole('checkbox').click();
    await press(page, 'Add against party');
    const form = page.getByRole('dialog', { name: /^Add 1 transaction/ });
    await pick(form, 'Party', 'Asha Stores');
    await expect(form).toContainText('Linked to Customer Asha Stores');
    await finish(form, 'Add against party');
    await main(page).getByRole('radio', { name: 'Assigned', exact: true }).click();
    await row(main(page), 'NEFT ASHA STORES').getByRole('checkbox').click();
    await press(page, /Post/);
    const question = page.getByRole('dialog', { name: /^Post 1 transaction/ });
    await expect(question).toContainText('1 receipt');
    await press(question, /^Post/);
    await expect(question).toBeHidden({ timeout: 30_000 });
    await page.goto('/accounting/day-book');
    await expect(main(page)).toContainText('NEFT ASHA STORES');
  });
});
