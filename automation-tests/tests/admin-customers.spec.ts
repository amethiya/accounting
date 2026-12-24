import { test } from '../support/admin.ts';
import { month, signInAnswer, useCustomer } from '../support/customer.ts';
import { main, press, row } from '../support/screen.ts';
import { PASSWORD, WEB_URL } from '../support/settings.mjs';
import { expect } from '../support/test.ts';

test.describe('Admin portal: firms and people', () => {
  const customer = useCustomer();

  test('a stopped firm cannot work, is told why, and works again when it is allowed', async ({ page, openAs }) => {
    await page.goto(`/firms/${customer.firmId}`);
    await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(customer.firmName);
    await press(main(page), 'Stop this firm');
    await press(page.getByRole('alertdialog'), 'Stop this firm');
    await expect(main(page)).toContainText('This firm is stopped.');

    const desk = `/practice/portal/customers?period=${month()}`;
    // The accountant sees the reason in the app, and the server refuses the firm's own desk too.
    const accountant = await openAs(customer.accountant);
    await accountant.goto('/');
    await expect(accountant.getByText(`${customer.firmName} is stopped`)).toBeVisible();
    await expect(customer.asFirm('GET', desk)).rejects.toThrow(/TENANCY_FIRM_STOPPED/);
    await expect(customer.inBooks('GET', '/masters/parties')).rejects.toThrow(/403/);
    // The customer of that firm keeps the own books.
    const own = await openAs(customer.mobile);
    await own.goto('/');
    await expect(main(own)).toContainText(customer.firmName);

    await press(main(page), 'Allow this firm again');
    const question = page.getByRole('alertdialog');
    if (await question.isVisible()) await press(question, /^Allow/);
    await expect(main(page)).not.toContainText('This firm is stopped.');
    await accountant.reload();
    await expect(accountant.getByText(`${customer.firmName} is stopped`)).toHaveCount(0);
    await customer.asFirm('GET', desk);
  });

  test('a customer who signs in with a mobile number is found and shown by that number', async ({ page }) => {
    await page.goto('/users');
    await main(page).getByRole('searchbox').fill(customer.mobile);
    const person = row(main(page), 'Ramesh Customer');
    await expect(person).toContainText(customer.mobile);
    await expect(person).not.toContainText('mobile.invalid');
    await person.getByRole('cell').first().click();
    await expect(page.getByRole('dialog')).toContainText(customer.mobile);
    await expect(page.getByRole('dialog')).not.toContainText('mobile.invalid');
  });

  test('signing a person out everywhere ends the open session', async ({ page, browser }) => {
    const visitor = await browser.newPage();
    await visitor.goto(`${WEB_URL}/login`);
    await visitor.getByLabel(/^Email/).fill(customer.mobile);
    await visitor.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await press(visitor, 'Sign in');
    await expect(main(visitor)).toContainText(customer.firmName);

    await page.goto('/users');
    await main(page).getByRole('searchbox').fill(customer.mobile);
    await row(main(page), 'Ramesh Customer').getByRole('cell').first().click();
    await press(page.getByRole('dialog'), 'Sign out everywhere');
    const question = page.getByRole('alertdialog');
    if (await question.isVisible()) await press(question, 'Sign out everywhere');
    await expect(page.getByText('is signed out on every device').first()).toBeVisible();
    await visitor.reload();
    await expect(visitor).toHaveURL(/\/login/);
    await visitor.close();
  });

  test('five wrong passwords lock a person, and the admin unlocks them', async ({ page }) => {
    const mobile = customer.mobile;
    for (let attempt = 1; attempt <= 5; attempt += 1) await signInAnswer({ email: mobile, password: 'Wrong@12345' });
    expect((await signInAnswer({ email: mobile, password: PASSWORD })).status, 'the right password, too late').not.toBe(200);
    await page.goto('/users');
    await main(page).getByRole('searchbox').fill(mobile);
    await row(main(page), 'Ramesh Customer').getByRole('cell').first().click();
    await expect(page.getByRole('dialog')).toContainText('Locked after too many wrong passwords.');
    await press(page.getByRole('dialog'), 'Unlock');
    const question = page.getByRole('alertdialog');
    if (await question.isVisible()) await press(question, 'Unlock');
    await expect(page.getByRole('dialog')).toContainText('Active');
    expect((await signInAnswer({ email: mobile, password: PASSWORD })).status).toBe(200);
  });

  test('search finds a page by everyday words', async ({ page }) => {
    await page.goto('/');
    // The keys work once the page is there.
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('stop user');
    await expect(page.getByRole('dialog').getByRole('option').first()).toContainText('All users');
  });

  test('the main pages fit a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    for (const path of ['/', '/firms', `/firms/${customer.firmId}`, '/users', '/plans', '/plans/customers', '/plans/bills', '/partners', '/branding', '/audit', '/gst-rules']) {
      await page.goto(path);
      await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} is wider than the phone`).toBeLessThanOrEqual(390);
    }
  });
});
