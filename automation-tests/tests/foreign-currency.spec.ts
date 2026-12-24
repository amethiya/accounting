import type { Page } from '@playwright/test';

import { dayFromToday } from '../support/company.ts';
import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

async function fillInvoice(page: Page): Promise<void> {
  await page.goto('/multicurrency/documents/new/invoice');
  await pick(main(page), 'Customer abroad', 'Boston Imports');
  await press(main(page), /^Use the saved rate 85/);
  await type(main(page), 'Country', 'United States');
  await pick(main(page), 'Item 1', 'Pen');
  await fillIn(main(page), { 'Quantity 1': '10', 'Price (USD) 1': '20' });
}

test.describe('Foreign currency', () => {
  useCompany({ features: ['multi_currency'] }, async (c) => {
    await c.customer('Boston Imports', { stateCode: '96' });
    await c.item('Pen');
  });

  test('bill a customer in dollars: the books get rupees', async ({ page }) => {
    await page.goto('/multicurrency/rates');
    const rate = await openWindow(page, 'Add a rate');
    await fillIn(rate, { 'Rupees for one unit': '85' });
    await finish(rate);
    await fillInvoice(page);
    await press(main(page), 'Save and post');
    // Selling abroad without GST needs a letter of undertaking. Without it the app must say no.
    await expect(main(page).getByRole('alert')).toContainText('No letter of undertaking covers');

    await page.goto('/multicurrency/rates');
    const letter = await openWindow(page, /letter/i);
    await fillIn(letter, { 'Reference number (ARN)': 'AD270326000001X', 'Valid from': '2025-04-01', 'Valid until': dayFromToday(90) });
    await finish(letter);
    await fillInvoice(page);
    await press(main(page), 'Save and post');
    await expect(page).toHaveURL(/documents\/[0-9a-f-]{36}/);
    await expect(main(page)).toContainText('₹17,000.00');
    await page.goto('/multicurrency/documents');
    await expect(row(main(page), 'Boston Imports')).toContainText('₹17,000.00');
    await page.goto('/multicurrency/outstanding');
    await expect(row(main(page), 'Boston Imports')).toContainText('17,000.00');
  });
});
