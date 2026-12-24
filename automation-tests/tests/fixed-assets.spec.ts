import { confirm, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Fixed assets', () => {
  useCompany({ features: ['fixed_assets'] });

  test('add an asset and charge one year of depreciation', async ({ page }) => {
    await page.goto('/fixed-assets/categories');
    const category = await openWindow(page, 'Add category');
    await fillIn(category, { Name: 'Vehicles', 'Useful life (years)': '10', 'Value left at the end (%)': '0', 'Income-tax rate (%)': '15' });
    await finish(category);
    await page.goto('/fixed-assets/register');
    const asset = await openWindow(page, 'Add asset');
    await type(asset, 'Name', 'Delivery van');
    await pick(asset, 'Category', 'Vehicles');
    await fillIn(asset, { Cost: '365000', 'Bought on': '2025-04-01', 'In use from': '2025-04-01', 'Useful life (years)': '10' });
    await finish(asset);
    await expect(main(page)).toContainText('Delivery van');
    await page.goto('/fixed-assets/depreciation');
    await main(page).getByRole('textbox', { name: 'Charge up to' }).fill('2026-03-31');
    await main(page).getByRole('textbox', { name: 'Charge up to' }).press('Tab');
    // 3,65,000 over ten years, charged by the day: 365 of 3,652 days.
    await expect(row(main(page), 'Delivery van')).toContainText('₹36,480.01');
    await press(main(page), 'Post depreciation');
    await confirm(page, /^Post/);
    await expect(row(main(page), '31-03-2026', '₹36,480.01')).toBeVisible();
    await page.goto('/fixed-assets/register');
    await expect(row(main(page), 'Delivery van')).toContainText('₹3,28,519.99');
  });
});
