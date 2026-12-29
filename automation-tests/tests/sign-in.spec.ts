import { createRequire } from 'node:module';
import { join } from 'node:path';

import { linkInMailTo } from '../support/mail.ts';
import { finish, main, press, type } from '../support/screen.ts';
import { PASSWORD, REPO_DIR, WEB_URL } from '../support/settings.mjs';
import { demoUser, expect, signIn, test } from '../support/test.ts';

/** Does what the authenticator app on a phone does: turns the key into the 6 digits of this moment. */
const codeNow = (key: string): string => createRequire(join(REPO_DIR, 'Backend/api/package.json'))('otplib').authenticator.generate(key);

test.describe('Signing in', () => {
  test('the right e-mail and password open the app @quick', async ({ browser }) => {
    const page = await browser.newPage();
    await signIn(page, demoUser('sales-user'));
    await expect(main(page).getByRole('heading', { level: 1 })).toContainText('Sales');
    await page.close();
  });

  test('a wrong password is refused @quick', async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/login`);
    await page.getByLabel(/^Email/).fill(demoUser('store-user'));
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await press(page, 'Sign in');
    await expect(main(page)).toContainText('Incorrect email, mobile number or password.');
    await expect(page).toHaveURL(/login/);
    await page.close();
  });

  test('someone who is not signed in is sent to the sign-in page', async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/sales/invoices`);
    await expect(page).toHaveURL(/login/);
    await page.close();
  });

  test('signing out really ends it', async ({ browser }) => {
    const page = await browser.newPage();
    await signIn(page, demoUser('store-user'));
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page.getByRole('button', { name: 'Log out' }).or(page.getByRole('menuitem', { name: 'Log out' })).click();
    await expect(page).toHaveURL(/login/);
    await page.goto(`${WEB_URL}/inventory/stock`);
    await expect(page).toHaveURL(/login/);
    await page.close();
  });

  test('one person can be signed in at one place only', async ({ browser }) => {
    const first = await browser.newContext();
    const second = await browser.newContext();
    const a = await first.newPage();
    await signIn(a, demoUser('data-entry-operator'), PASSWORD);
    await signIn(await second.newPage(), demoUser('data-entry-operator'), PASSWORD);
    await a.reload();
    await expect(a).toHaveURL(/login/);
    await first.close();
    await second.close();
  });

  test('forgot password: the e-mailed link sets a new one', async ({ browser }) => {
    const email = 'autotest-owner14@example.com'; // Nobody else in the tests uses this person.
    const password = `New-start-${Date.now()}`;
    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/login`);
    await main(page).getByRole('link', { name: 'Forgot password?' }).click();
    await expect(main(page)).toContainText('Forgot your password?');
    await main(page).getByRole('textbox').fill(email);
    await press(main(page), 'Send the link');
    await expect(main(page)).toContainText('Check your email');

    await page.goto(await linkInMailTo(email, /http\S+reset-password\S+/));
    await expect(main(page)).toContainText('Choose a new password');
    for (const box of await main(page).locator('input[type=password]').all()) await box.fill(password);
    await press(main(page), 'Save new password');
    await expect(main(page)).toContainText('Your password is changed');
    await signIn(page, email, password);
    await page.close();
  });

  test('two-step sign-in asks for a code from the phone, until it is turned off', async ({ browser }) => {
    const email = demoUser('store-user');
    const page = await browser.newPage();
    const menu = async () => {
      await page.getByRole('button', { name: /^Account menu/ }).click();
      await page.getByText('Two-step sign-in').click();
    };
    await signIn(page, email);
    await menu();
    const window = page.getByRole('dialog');
    await window.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await press(window, 'Continue');
    await expect(window.getByRole('img', { name: /QR code/ })).toBeVisible();
    const key = (await window.getByText(/^[A-Z2-7]{16,}$/).innerText()).trim();
    await type(window, '6-digit code from the app', codeNow(key));
    await press(window, 'Turn on');
    await expect(window.getByRole('listitem')).toHaveCount(10);
    const recovery = await window.getByRole('listitem').first().innerText();
    await press(window, 'I have saved them');

    // Another computer: the password alone is not enough. A recovery code works in place of the phone.
    const second = await browser.newPage();
    await second.goto(`${WEB_URL}/login`);
    await second.getByLabel(/^Email/).fill(email);
    await second.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await press(second, 'Sign in');
    await second.getByLabel('Authentication code').fill(recovery);
    await press(second, 'Verify and sign in');
    await expect(second).not.toHaveURL(/login/);
    await second.close();

    await page.goto(`${WEB_URL}/login`);
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await press(page, 'Sign in');
    await page.getByLabel('Authentication code').fill(codeNow(key));
    await press(page, 'Verify and sign in');
    await expect(page).not.toHaveURL(/login/);
    await menu();
    await window.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await press(window, 'Turn off');
    await expect(page).toHaveURL(/login/);
    await signIn(page, email);
    await page.close();
  });
});

test.describe('My choices', () => {
  test.use({ person: demoUser('two-companies') });

  test('read the app in Hindi and go back to English', async ({ page }) => {
    const language = async (choice: string | RegExp) => {
      await page.goto('/');
      await page.getByRole('banner').getByRole('button').last().click();
      await page.getByRole('button', { name: /My profile|मेरी प्रोफ़ाइल/ }).or(page.getByRole('menuitem', { name: /My profile|मेरी प्रोफ़ाइल/ })).first().click();
      const form = page.getByRole('dialog');
      await form.getByRole('combobox').click();
      await page.getByRole('option', { name: choice }).click();
      await form.getByRole('button', { name: /^(Save|सहेजें|सेव)/ }).click();
      await expect(form).toBeHidden();
    };
    await language('Hindi');
    await expect(page.locator('html')).toHaveAttribute('lang', /^hi/);
    await expect(page.locator('body')).toContainText(/[\u0900-\u097F]{4}/);
    await language(/^(English|अंग्रेज़ी|अंग्रेजी)$/);
    await expect(page.locator('html')).toHaveAttribute('lang', /^en/);
  });

  test('switch between light and dark', async ({ page }) => {
    await page.goto('/');
    const background = () => page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
    const choose = async (name: string) => {
      await page.getByRole('button', { name: /^Account menu/ }).click();
      await page.getByText(name, { exact: true }).click();
      await page.keyboard.press('Escape');
    };
    await choose('Light');
    const light = await background();
    await choose('Dark');
    await expect.poll(background).not.toBe(light);
    await choose('Light');
    await expect.poll(background).toBe(light);
  });

  test('choose other colours, keep them after a reload, and go back', async ({ page }) => {
    await page.goto('/');
    const colour = () => page.locator('html').evaluate((html) => getComputedStyle(html).getPropertyValue('--color-primary'));
    const choose = async (name: string) => {
      await page.getByRole('button', { name: /^Account menu/ }).click();
      await page.getByRole('menuitem', { name: 'Colours' }).click();
      const window = page.getByRole('dialog');
      await expect(window.getByRole('group', { name: 'Colour combinations' }).getByRole('button')).toHaveCount(11);
      await press(window, name);
      await press(window, 'Done');
      await expect(window).toBeHidden();
    };
    const standard = await colour();
    await choose('Bank navy and brass');
    expect(await colour()).not.toBe(standard);
    const navy = await colour();
    await page.reload();
    await expect.poll(colour).toBe(navy);
    await choose('Standard');
    await expect.poll(colour).toBe(standard);
  });

  test('change my name in my profile', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page.getByText('My profile').click();
    await type(page.getByRole('dialog'), 'Full name', 'Two Companies Renamed');
    await finish(page.getByRole('dialog'));
    await page.reload();
    await expect(page.getByRole('button', { name: /^Account menu/ })).toHaveAccessibleName(/Two Companies Renamed/);
  });
});
