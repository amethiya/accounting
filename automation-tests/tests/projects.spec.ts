import { fillIn, finish, main, openWindow, pick, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Projects', () => {
  useCompany({ features: ['projects'] }, async (c) => {
    await c.customer('Asha Stores');
  });

  test('log time on a project: hours and the amount to bill are right', async ({ page }) => {
    await page.goto('/projects/people');
    const person = await openWindow(page, 'Add person');
    await fillIn(person, { Person: 'Ravi', 'Charged per hour': '500', 'Costs you per hour': '200' });
    await finish(person);
    await page.goto('/projects/list');
    const form = await openWindow(page, 'Add project');
    await type(form, 'Project name', 'Shop fitting');
    await pick(form, 'Customer', 'Asha Stores');
    await finish(form);
    const time = await openWindow(page, 'Log time');
    await pick(time, 'Person', 'Ravi');
    await fillIn(time, { Hours: '3', 'What was done': 'Shelves' });
    await finish(time);
    // 3 hours x 500 to bill, 3 hours x 200 cost.
    await expect(main(page)).toContainText('₹1,500.00');
    await expect(main(page)).toContainText('₹600.00');
    await page.goto('/projects/hours');
    await expect(row(main(page), 'Ravi')).toContainText('3');
  });
});
