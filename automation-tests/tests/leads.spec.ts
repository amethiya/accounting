import { fillIn, finish, main, openWindow, pick, press, row } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Sales leads', () => {
  useCompany({ features: ['crm'] });

  test('add a lead, move it a stage, then win it as a customer', async ({ page }) => {
    await page.goto('/leads/board');
    const form = await openWindow(page, 'Add lead');
    await fillIn(form, { 'Name of person or business': 'Meera Textiles', 'Likely value': '50000', Phone: '9820033333' });
    await finish(form);
    await press(main(page), 'Change stage');
    await pick(page.getByRole('dialog'), /stage/i, 'Contacted');
    await finish(page.getByRole('dialog'));
    await page.goto('/leads/board');
    await expect(main(page).getByRole('region', { name: 'Contacted' })).toContainText('Meera Textiles');
    await expect(main(page).getByRole('region', { name: 'Contacted' })).toContainText('₹50,000.00');
    await main(page).getByRole('link', { name: /Meera Textiles/ }).first().click();
    await press(main(page), 'Won: make customer');
    await pick(page.getByRole('dialog'), 'State', /Maharashtra/);
    await finish(page.getByRole('dialog'), 'Won: make customer');
    await expect(main(page).getByText('Won', { exact: true }).first()).toBeVisible();
    await page.goto('/masters/customers');
    await expect(row(main(page), 'Meera Textiles')).toBeVisible();
  });

  test('add a stage of your own', async ({ page }) => {
    await page.goto('/leads/stages');
    const form = await openWindow(page, 'Add stage');
    await fillIn(form, { 'Stage name': 'Site visit' });
    await finish(form);
    await page.goto('/leads/board');
    await expect(main(page).getByRole('region', { name: 'Site visit' })).toBeVisible();
  });
});
