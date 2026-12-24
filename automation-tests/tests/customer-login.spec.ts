import { newMobile, signInAnswer, useCustomer } from '../support/customer.ts';
import { main, press, row, type } from '../support/screen.ts';
import { PASSWORD, WEB_URL } from '../support/settings.mjs';
import { expect, signIn, test } from '../support/test.ts';

test.describe('Customer portal: signing in', () => {
  const customer = useCustomer();

  test('the first sign-in asks for an own password, and refuses the mobile number as password', async ({ openAs, browser }) => {
    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/papers/customers');
    await press(row(main(accountant), customer.name), `Logins of ${customer.name}`);
    const window = accountant.getByRole('dialog');
    const mobile = newMobile();
    await type(window, 'Name of the person', 'Sunita Shop');
    await type(window, 'Mobile number or email', mobile);
    await press(window, 'Make login');
    await expect(window).toContainText('Login for Sunita Shop is ready');
    const first = ((await window.textContent()) ?? '').match(/[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}/)![0];

    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/login`);
    await page.getByLabel(/^Email/).fill(mobile);
    await page.getByLabel('Password', { exact: true }).fill(first);
    await press(page, 'Sign in');
    const own = page.getByLabel('New password', { exact: true });
    const save = page.locator('form button[type=submit]');
    const again = page.getByLabel(/again|confirm|repeat/i);
    await own.fill(mobile);
    if (await again.count()) await again.first().fill(mobile);
    await save.click();
    await expect(page.getByRole('alert').first()).toContainText("Your password can't be your email or mobile number.");
    await own.fill(PASSWORD);
    if (await again.count()) await again.first().fill(PASSWORD);
    await save.click();
    await expect(page).not.toHaveURL(/login/);
    await expect(main(page)).toContainText(`Send papers to ${customer.firmName}`);
    await page.close();
  });

  test('a wrong password is refused in words that fit a mobile number too', async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/login`);
    await page.getByLabel(/^Email/).fill(newMobile());
    await page.getByLabel('Password', { exact: true }).fill('Wrong@12345');
    await press(page, 'Sign in');
    await expect(page.getByRole('alert').first()).toContainText('Incorrect email, mobile number or password.');
    await page.close();
  });

  test('someone who forgot the password of a mobile login is told to ask the accountant', async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(`${WEB_URL}/forgot-password`);
    await page.getByRole('textbox').fill('98200 12345');
    await page.locator('form button[type=submit]').click();
    await expect(page.locator('form').first()).toContainText('ask your accountant for a new password');
    await expect(page.locator('form').first()).not.toContainText('Enter a valid email');
    await page.close();
  });

  test('the customer sees only the simple menu, and no accounting or settings of the firm', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/');
    const menu = page.getByRole('navigation').first();
    await expect(menu).toContainText('Papers');
    await expect(menu).not.toContainText(/Journal|Trial balance|Day book|Clients/);
    for (const path of ['/accounting/vouchers', '/practice/clients', '/settings/users']) {
      await page.goto(path);
      await expect(main(page).or(page.locator('body')).first()).not.toContainText(/New voucher|Add client|Invite/);
    }
  });

  test('My profile shows the mobile number, not a made-up e-mail', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/');
    await press(page.getByRole('banner'), /Ramesh/);
    await page.getByRole('menuitem', { name: 'My profile' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByLabel('You sign in with')).toHaveValue(customer.mobile);
    await expect(page.locator('body')).not.toContainText('mobile.invalid');
  });

  test('a customer changes the password and signs in with the new one', async ({ browser }) => {
    const mobile = newMobile();
    await customer.newLogin(mobile, 'Password Changer');
    const page = await browser.newPage();
    await signIn(page, mobile);
    await press(page.getByRole('banner'), /Password Changer/);
    await page.getByRole('menuitem', { name: 'Change password' }).click();
    const window = page.getByRole('dialog');
    const boxes = window.locator('input[type=password]');
    await boxes.nth(0).fill(PASSWORD);
    for (let i = 1; i < (await boxes.count()); i++) await boxes.nth(i).fill('Another@12345');
    await window.locator('button[type=submit]').click();
    await expect(page).toHaveURL(/login/);
    expect((await signInAnswer({ email: mobile, password: PASSWORD })).status).toBe(401);
    expect((await signInAnswer({ email: mobile, password: 'Another@12345' })).status).toBe(200);
    await page.close();
  });

  test('a login that is turned off closes the books at once, and opens them again when turned on', async ({ browser }) => {
    const mobile = newMobile();
    await customer.newLogin(mobile, 'Gone Helper');
    const login = customer.loginId;
    const page = await browser.newPage();
    await signIn(page, mobile);
    await expect(main(page)).toContainText('Send papers to');
    await customer.asFirm('POST', `/practice/portal/logins/${login}/turn-off`);
    await page.goto(`${WEB_URL}/papers`);
    await expect(page.locator('body')).not.toContainText('Everything you sent to your accountant');
    await customer.asFirm('POST', `/practice/portal/logins/${login}/turn-on`);
    await page.close();
    const back = await browser.newPage();
    await signIn(back, mobile);
    await expect(main(back)).toContainText('Send papers to');
    await back.close();
  });
});
