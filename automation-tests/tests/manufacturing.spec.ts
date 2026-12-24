import { finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Manufacturing', () => {
  useCompany({ features: ['manufacturing'] }, async (c) => {
    await c.item('Table');
    await c.item('Wood', { openingStock: '100', openingStockRate: '50' });
  });

  test('make 5 tables from a recipe: wood goes down and tables come in', async ({ page }) => {
    await page.goto('/manufacturing/recipes');
    const recipe = await openWindow(page, 'Add recipe');
    await pick(recipe, 'What is made', 'Table');
    await pick(recipe, 'Item 1', 'Wood');
    await type(recipe, 'Quantity 1', '4');
    await finish(recipe);
    await page.goto('/manufacturing/orders');
    const order = await openWindow(page, 'New work order');
    await pick(order, 'Recipe', 'Table');
    await type(order, 'Quantity', '5');
    await finish(order);
    // 5 tables need 20 wood at 50 each.
    await expect(main(page)).toContainText('Expected cost₹1,000.00');
    await press(main(page), 'Finish goods');
    await finish(page.getByRole('dialog'), 'Finish goods');
    await expect(main(page)).toContainText('5 of 5 made');
    await expect(main(page)).toContainText('Cost per unit₹200.00');
    await page.goto('/inventory/stock');
    await expect(row(main(page), 'Wood')).toContainText('80');
    await expect(row(main(page), 'Table')).toContainText('₹1,000.00');
  });
});
