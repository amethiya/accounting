import { linkInMailTo } from '../support/mail.ts';
import { finish, main, press, type } from '../support/screen.ts';
import { PASSWORD, WEB_URL } from '../support/settings.mjs';
import { demoUser, expect, signIn, test } from '../support/test.ts';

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
    await expect(main(page)).toContainText('Incorrect email or password.');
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
