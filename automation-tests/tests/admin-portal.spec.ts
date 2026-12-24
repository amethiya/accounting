import { confirm, fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { TestCompany } from '../support/company.ts';
import { PASSWORD, WEB_URL } from '../support/settings.mjs';
import { demoUser, expect, SPARE_ADMIN, test } from '../support/test.ts';

const now = Date.now().toString(36);

test.describe('Admin portal', () => {
  test.use({ portal: 'admin', person: demoUser('platform-admin') });

  test('the overview shows how many firms and businesses there are @quick', async ({ page }) => {
    await page.goto('/');
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Platform overview');
    await expect(main(page)).toContainText('Paying customers');
  });

  test('find an accounting firm and see its clients', async ({ page }) => {
    await page.goto('/firms');
    await main(page).getByRole('searchbox').fill('Demo CA Firm 2');
    await main(page).getByRole('cell', { name: /Demo CA Firm 2/ }).click();
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Demo CA Firm 2');
  });

  test('find a business and the accountant who looks after it', async ({ page }) => {
    await page.goto('/businesses');
    await main(page).getByRole('searchbox').fill('Demo Company C');
    await expect(row(main(page), 'Demo Company C')).toContainText('Demo CA Firm 2');
    await main(page).getByRole('searchbox').fill('no such business');
    await expect(row(main(page), 'Demo Company C')).toHaveCount(0);
  });

  test('stop a person from signing in, then allow it again', async ({ page, browser }) => {
    await page.goto('/users');
    await main(page).getByRole('searchbox').fill('demo-b-operator');
    await main(page).getByRole('cell', { name: /demo-b-operator/ }).click();
    await press(page.getByRole('dialog'), 'Stop sign-in');
    await press(page.getByRole('alertdialog'), 'Stop sign-in');
    await expect(page.getByRole('dialog')).toContainText('Stopped');

    const visitor = await browser.newPage();
    await visitor.goto(`${WEB_URL}/login`);
    await visitor.getByLabel(/^Email/).fill(demoUser('b-operator'));
    await visitor.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await press(visitor, 'Sign in');
    await expect(visitor.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await expect(visitor).toHaveURL(/login/);

    await press(page.getByRole('dialog'), /^Allow/);
    await expect(page.getByRole('dialog')).toContainText('Active');
    await press(visitor, 'Sign in');
    await expect(visitor).not.toHaveURL(/login/);
    await visitor.close();
  });

  test('make a plan and put it on sale', async ({ openAs }) => {
    const page = await openAs(demoUser('billing-finance'), 'admin');
    await page.goto('/plans/new');
    await fillIn(main(page), { Name: `Test plan ${now}`, 'Short code': `test-${now}`, 'Fixed price': '999' });
    await press(main(page), /^(Save|Create)/);
    await press(main(page), 'Put on sale');
    await confirm(page, /^Put on sale/);
    await page.goto('/plans');
    await expect(row(main(page), `Test plan ${now}`)).toContainText('999');
    await expect(row(main(page), `Test plan ${now}`)).toContainText('On sale');
  });

  test('add a partner in five steps', async ({ openAs }) => {
    // Only a super admin may do this.
    const page = await openAs(SPARE_ADMIN, 'admin');
    await page.goto('/partners/new');
    await type(main(page), "Firm's name", `Partner ${now}`);
    await press(main(page), 'Next');
    await expect(main(page).getByRole('textbox', { name: 'Web address' })).toHaveValue(`partner-${now}`);
    await press(main(page), 'Next');
    await fillIn(main(page), { 'Full name': 'Partner Owner', Email: `partner-${now}@example.com`, 'Mobile number': '9820066666' });
    await press(main(page), 'Next');
    await expect(main(page)).toContainText('Only plans on sale');
    await press(main(page), 'Next');
    await press(main(page), 'Create partner');
    await expect(main(page)).toContainText(`Partner ${now}`);
    await page.goto('/partners');
    await expect(row(main(page), `Partner ${now}`)).toBeVisible();
  });

  test('make a brand from a copy', async ({ page }) => {
    await page.goto('/branding/new');
    await type(main(page), 'Product name', `Brand ${now}`);
    await press(main(page), 'Create brand');
    await expect(page).not.toHaveURL(/new$/);
    await expect(main(page)).toContainText(`Brand ${now}`);
  });

  test('ask a company for permission to look at its books', async ({ page, setup, owner }) => {
    const company = new TestCompany();
    await company.create(setup, owner.id, {});
    await page.goto('/support-access');
    const form = await openWindow(page, 'Ask a company');
    await pick(form, 'Company', company.name);
    await type(form, 'Why do you need to look?', 'You told us the GST report shows the wrong total.');
    await finish(form, 'Send request');
    await expect(main(page)).toContainText(company.name);
  });

  test('invite a person to the platform team', async ({ page }) => {
    await page.goto('/platform-users');
    const form = await openWindow(page, 'Invite');
    await fillIn(form, { 'Full name': 'New Helper', Email: `helper-${now}@example.com`, 'Mobile number': '9820055555' });
    await form.getByRole('checkbox', { name: 'Support Agent' }).check();
    await finish(form, 'Send invitation');
    await expect(main(page)).toContainText(`helper-${now}@example.com`);
  });

  test('GST rules show the value in force', async ({ page }) => {
    await page.goto('/gst-rules');
    await expect(main(page)).toContainText('B2C large invoice limit');
    await expect(main(page)).toContainText('₹1,00,000.00');
  });

  test('the history of the platform fills by itself', async ({ page }) => {
    await page.goto('/audit');
    await expect(main(page)).toContainText(/\d+ entries/);
    await expect(main(page).getByRole('row').nth(1)).toContainText(/\d\d-\d\d-\d{4}/);
  });

  test('how long files are kept', async ({ page }) => {
    await page.goto('/data-retention');
    await expect(main(page)).toContainText('8 years');
  });

  test('what people use', async ({ page, setup, owner }) => {
    test.setTimeout(120_000);
    const company = new TestCompany();
    await company.create(setup, owner.id, {});
    await company.customer('Counted Customer');
    // The server saves its counts every 30 seconds.
    await expect(async () => {
      await page.goto('/usage');
      await main(page).getByRole('radio', { name: 'Everyone' }).click();
      await expect(main(page).getByRole('region', { name: 'At a glance' })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 90_000 });
  });
});
