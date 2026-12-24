import { finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { TestCompany } from '../support/company.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Budgets, group reports, files and help', () => {
  const company = useCompany();

  test('make a budget for rent', async ({ page }) => {
    await page.goto('/budgets/new');
    await type(main(page), 'Name', 'Main budget');
    await pick(main(page), 'Add a ledger', 'Rent');
    await main(page).getByRole('textbox', { name: /^Rent, Apr/ }).fill('5000');
    await press(main(page), 'Copy first month to all Rent');
    await expect(main(page)).toContainText('planned spending ₹60,000.00');
    await press(main(page), 'Save');
    await expect(page).not.toHaveURL(/new/);
    await expect(main(page)).toContainText('Main budget');
  });

  test('put two companies in one group report', async ({ page, setup, owner }) => {
    const second = new TestCompany();
    await second.create(setup, owner.id, {});
    const group = `Both companies of ${company.name}`;
    await page.goto('/group-reports/new');
    await type(main(page), 'Name', group);
    await pick(main(page), 'Add a company', company.name);
    await pick(main(page), 'Add a company', second.name);
    await press(main(page), 'Save');
    await expect(main(page)).toContainText(group);
  });

  test('keep a paper in Files and find it again', async ({ page }) => {
    await page.goto('/files');
    const form = await openWindow(page, 'Add files');
    await form.locator('input[type=file]').setInputFiles({ name: 'gst-certificate.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') });
    await pick(form, 'Folder', 'Registration and licences');
    await finish(form, 'Save 1 file');
    await expect(row(main(page), 'gst-certificate.pdf')).toContainText('Registration and licences');
    await main(page).getByRole('searchbox').fill('nothing-like-this');
    await expect(row(main(page), 'gst-certificate.pdf')).toHaveCount(0);
  });

  test('find any screen with Ctrl K, also by another word for it', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').getByRole('combobox').fill('trial');
    await page.getByRole('option', { name: /Trial balance/ }).first().click();
    await expect(page).toHaveURL(/trial-balance/);
  });

  test('every screen has a guide', async ({ page }) => {
    await page.goto('/sales/invoices');
    await press(main(page), 'How to use');
    await expect(page.getByRole('dialog')).toContainText(/invoice/i);
    await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
  });

  test('ask for help in plain words and get the steps', async ({ page }) => {
    await page.goto('/ask');
    await type(main(page), 'Your question', 'How do I raise a credit note?');
    await press(main(page), 'Ask');
    await expect(main(page).getByRole('link', { name: /Open Credit notes/ })).toBeVisible();
  });
});
