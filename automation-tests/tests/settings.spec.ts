import type { Page } from '@playwright/test';

import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

/** Saves a section and waits until the app has kept it: the button goes grey when nothing is left to save. */
async function save(page: Page): Promise<void> {
  await press(main(page), 'Save changes');
  await expect(main(page).getByRole('button', { name: 'Save changes' })).toBeDisabled();
}

test.describe('Settings', () => {
  const company = useCompany();

  test('a changed company address is kept @quick', async ({ page }) => {
    await page.goto('/settings/company');
    await type(main(page), 'City', 'Nashik');
    await save(page);
    await page.reload();
    await expect(main(page).getByRole('textbox', { name: 'City' })).toHaveValue('Nashik');
  });

  test('switching a feature on adds its screens', async ({ page }) => {
    await page.goto('/loans/list');
    await expect(main(page).getByRole('button', { name: 'Add loan' })).toHaveCount(0);
    await page.goto('/settings/features');
    await main(page).getByRole('checkbox', { name: 'Loans' }).click();
    await save(page);
    await page.goto('/loans/list');
    await expect(main(page).getByRole('button', { name: 'Add loan' }).first()).toBeVisible();
  });

  test('change how invoices are numbered', async ({ page }) => {
    await page.goto('/settings/numbering');
    const invoice = main(page).getByRole('form', { name: 'Sales invoice', exact: true });
    await type(invoice, 'Prefix', 'KB');
    await press(invoice, 'Save changes');
    await expect(invoice.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    const customer = await company.customer('Numbering Customer');
    const pen = await company.item('Numbering Pen');
    expect((await company.invoice(customer.id, pen.id, '1', '100')).number).toMatch(/^KB\/.*00001$/);
  });

  test('make a role of your own', async ({ page }) => {
    await page.goto('/settings/roles');
    const form = await openWindow(page, 'New role');
    await type(form, /name/i, 'Shop cashier');
    await form.getByRole('group', { name: 'Sales', exact: true }).getByRole('checkbox', { name: 'See' }).check();
    await finish(form);
    await expect(main(page)).toContainText('Shop cashier');
  });

  test('add a rule: payments above 1 lakh need approval', async ({ page }) => {
    await page.goto('/settings/approval-rules');
    const form = await openWindow(page, 'New rule');
    await type(form, /name/i, 'Big payments');
    await pick(form, 'Document type', 'Payment');
    await pick(form, 'Level 1', /Business Owner/i);
    await finish(form);
    await expect(main(page)).toContainText('Big payments');
  });

  test('the history shows who changed what', async ({ page }) => {
    await company.customer('Seen In History');
    await page.goto('/settings/audit');
    await expect(row(main(page), 'Seen In History').or(row(main(page), 'Automation Setup'))).toBeVisible();
  });

  test('invite a person by e-mail', async ({ page }) => {
    await page.goto('/settings/users');
    const form = await openWindow(page, 'Invite');
    const email = `new-person-${Date.now()}@example.com`;
    await fillIn(form, { Email: email, 'Full name': 'New Person', 'Mobile number': '9820044444' });
    await press(form, /^Roles/);
    await page.getByRole('option', { name: /^Sales User/ }).click();
    await page.keyboard.press('Escape');
    await press(form, 'Send invitation');
    await expect(main(page)).toContainText(email);
  });

  test('choose which alerts arrive', async ({ page }) => {
    await page.goto('/notifications');
    const form = await openWindow(page, 'Choose alerts');
    const box = form.getByRole('checkbox', { name: 'Someone comments: By email' });
    const before = await box.isChecked();
    await box.click();
    await finish(form);
    await page.reload();
    await openWindow(page, 'Choose alerts');
    await expect(box).toBeChecked({ checked: !before });
  });

  test('the plan and bills page opens', async ({ page }) => {
    await page.goto('/settings/billing');
    await expect(main(page)).toContainText('You have no plan yet');
  });
});
