import type { Page } from '@playwright/test';

import { test } from '../support/admin.ts';
import { TestCompany } from '../support/company.ts';
import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect } from '../support/test.ts';

/** Gives a new business a plan, on trial or paid from today, and stays on the page of that customer. */
async function givePlan(page: Page, company: TestCompany, plan: string, start?: RegExp): Promise<void> {
  await page.goto('/plans/customers');
  const form = await openWindow(page, 'Give a plan');
  await form.getByRole('radio', { name: 'Business' }).check({ force: true });
  await pick(form, 'Customer', company.name);
  await pick(form, 'Plan', new RegExp(`^${plan}`));
  if (start) await form.getByRole('radio', { name: start }).check({ force: true });
  await finish(form, 'Give a plan');
  await expect(page).toHaveURL(/\/plans\/customers\/[0-9a-f-]+/);
}

/** A date typed as the screen shows it: 24-12-2026. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 + 19_800_000).toISOString().slice(0, 10);

test.describe('Admin portal: plans and bills', () => {
  let company: TestCompany;
  test.beforeEach(async ({ setup, owner }) => {
    company = new TestCompany();
    await company.create(setup, owner.id, {});
  });

  test('a paid plan makes a bill, and the payment is recorded', async ({ page }) => {
    await givePlan(page, company, 'Silver', /Paid from today/);
    await expect(main(page)).toContainText('Active');
    await expect(main(page)).toContainText(/BILL-\d+/);

    const form = await openWindow(page, 'Mark as paid');
    await form.getByLabel(/Date received/).fill(inDays(3));
    await press(form, 'Mark as paid');
    await expect(form).toContainText('Choose a day from the bill date to today.');
    await expect(form).toContainText('Enter a reference.');
    await form.getByLabel(/Date received/).fill(inDays(0));
    await type(form, /^Reference/, 'UTR 12345');
    await finish(form, 'Mark as paid');
    await expect(main(page).getByText('Paid', { exact: true })).toBeVisible();

    await page.goto('/plans/bills');
    await expect(row(main(page), company.name)).toContainText('Paid');
  });

  test('a free trial gets more days', async ({ page }) => {
    await givePlan(page, company, 'Gold');
    await expect(main(page)).toContainText('On trial');
    await expect(main(page)).toContainText('No bills yet');
    const until = main(page).locator('dl').getByText(/^\d\d-\d\d-\d{4}$/).first();
    const before = await until.textContent();

    const form = await openWindow(page, 'Extend trial');
    const days = form.getByLabel(/Days to add/);
    await days.fill('500');
    await press(form, 'Extend trial');
    await expect(form).toContainText('Enter a number from 1 to 90.');
    await days.fill('30');
    await finish(form, 'Extend trial');
    await expect(until).not.toHaveText(before ?? '');
  });

  test('a bigger plan can start now or at the next renewal', async ({ page }) => {
    await givePlan(page, company, 'Silver', /Paid from today/);
    let form = await openWindow(page, 'Change plan');
    await pick(form, 'Plan', /^Gold/);
    await form.getByRole('radio', { name: /At the next renewal/ }).check({ force: true });
    await finish(form, 'Change plan');
    await expect(main(page)).toContainText('Gold, from the next period');

    form = await openWindow(page, 'Change plan');
    await pick(form, 'Plan', /^Gold/);
    await form.getByRole('radio', { name: /^Now/ }).check({ force: true });
    await finish(form, 'Change plan');
    await expect(main(page)).toContainText('Gold (Monthly)');
    await expect(main(page)).not.toContainText('from the next period');
  });

  test('cancelling asks first, can be undone, and a plan can be taken away', async ({ page }) => {
    await givePlan(page, company, 'Silver', /Paid from today/);
    const question = page.getByRole('alertdialog');
    await press(main(page), 'Cancel plan');
    // The way back must not be called "Cancel" too: nobody could tell the two buttons apart.
    await expect(question.getByRole('button')).toHaveText(['Go back', 'Cancel plan']);
    await press(question, 'Go back');
    await expect(main(page)).not.toContainText('Undo cancellation');

    await press(main(page), 'Cancel plan');
    await press(question, 'Cancel plan');
    await expect(main(page)).toContainText('Changes stop on');
    await press(main(page), 'Undo cancellation');
    await press(question, 'Undo cancellation');
    await expect(main(page)).not.toContainText('Changes stop on');

    await press(main(page), 'Remove plan');
    await press(question, 'Remove plan');
    await expect(page).toHaveURL(/\/plans\/customers$/);
    await expect(row(main(page), company.name)).toHaveCount(0);
  });

  test('a wrong bill is cancelled with a reason', async ({ page }) => {
    await givePlan(page, company, 'Silver', /Paid from today/);
    const form = await openWindow(page, 'Cancel bill');
    await press(form, 'Cancel bill');
    await expect(form).toContainText('Enter a reason of at least 3 letters.');
    await type(form, /^Reason/, 'Given to the wrong business');
    await finish(form, 'Cancel bill');
    await expect(page.getByText('Bill cancelled', { exact: true })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Mark as paid' })).toHaveCount(0);
    await page.goto('/plans/bills');
    await row(main(page), company.name).getByRole('cell').first().click();
    await expect(page.getByRole('dialog')).toContainText('Given to the wrong business');
  });

  test('a customer with a plan is not offered for a second one', async ({ page }) => {
    await givePlan(page, company, 'Silver');
    await page.goto('/plans/customers');
    const form = await openWindow(page, 'Give a plan');
    await form.getByRole('radio', { name: 'Business' }).check({ force: true });
    await form.getByRole('combobox', { name: 'Customer' }).fill(company.name);
    await expect(page.getByRole('option').filter({ hasText: company.name })).toHaveCount(0);
  });
});

test.describe('Admin portal: what is sold', () => {
  test('a new plan with wrong values says what to correct', async ({ page }) => {
    await page.goto('/plans/new');
    await fillIn(main(page), { Name: 'Wrong plan', 'Short code': 'Bad Code!', 'Fixed price': '-5', 'Free trial days': '200' });
    await press(main(page), 'Create draft');
    for (const reason of ['Use 2 to 40 small letters, numbers or dashes.', 'Enter an amount such as 999 or 999.50.', 'Enter a value of at most 90.']) await expect(main(page)).toContainText(reason);
    await expect(page).toHaveURL(/\/plans\/new$/);
  });

  test('a plan says which part is open to everyone, and is archived', async ({ page }) => {
    const code = `short-${Date.now().toString(36)}`;
    await page.goto('/plans/new');
    await expect(main(page)).toContainText('Open on every plan for now');
    await fillIn(main(page), { Name: code, 'Short code': code, 'Fixed price': '10' });
    await press(main(page), 'Create draft');
    await press(main(page), 'Put on sale');
    await press(page.getByRole('alertdialog'), /^Put on sale/);
    await press(main(page), 'Archive');
    await press(page.getByRole('alertdialog'), /^Archive/);
    await expect(main(page)).toContainText('This plan is archived.');
  });

  test('billing settings refuse a tax without a name', async ({ page }) => {
    await page.goto('/plans/settings');
    await main(page).getByLabel('Tax name').fill('');
    await main(page).getByLabel('Rate in %').fill('18');
    await press(main(page), /^Save/);
    await expect(main(page)).toContainText('Fill in both the name and the rate, or neither.');
  });
});
