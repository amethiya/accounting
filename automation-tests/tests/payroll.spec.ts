import { confirm, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Payroll', () => {
  useCompany({ features: ['payroll'] });

  test('add an employee, set the pay and run a month', async ({ page }) => {
    await page.goto('/payroll/employees');
    const form = await openWindow(page, 'Add employee');
    await fillIn(form, { Name: 'Ravi Kumar', 'Joined on': '2026-04-01', 'Job title': 'Clerk' });
    await finish(form);
    const pay = await openWindow(page, 'Set pay');
    await type(pay, /^Basic/, '20000');
    await finish(pay);
    await expect(main(page)).toContainText('₹20,000.00');
    await page.goto('/payroll/runs');
    const run = await openWindow(page, 'Start a pay run');
    await type(run, 'Month', '2026-10');
    await finish(run, 'Start a pay run');
    await expect(row(main(page), 'Ravi Kumar')).toContainText('₹20,000.00');
    await press(main(page), /post|approve|finish/i);
    await confirm(page, /./);
    await expect(main(page).getByText('Approved', { exact: true }).first()).toBeVisible();
    // Paying the salary puts it in the books.
    await press(row(main(page), 'Salaries to employees'), 'Record payment');
    await pick(page.getByRole('dialog'), 'Paid from', 'Cash');
    await finish(page.getByRole('dialog'), /^(Save|Record|Pay)/);
    await expect(row(main(page), 'Salaries to employees')).toContainText('Paid');
  });
});
