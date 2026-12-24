import { Api } from '../support/api.ts';
import { API_URL } from '../support/settings.mjs';
import { box, button, choose, expect, openTab, seen, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** Signing in and out of the phone app, language, and what happens without internet. */

const firm = useFirm();

test('a wrong password is refused in plain words', async ({ phone }) => {
  await signInOnPhone(phone, firm.customer.email, 'not-the-password');
  await expect(words(phone, 'Incorrect email or password.')).toBeVisible();
  await box(phone, 'Password').fill('');
  await tap(phone, 'Sign in');
  await expect(words(phone, 'Enter your email or mobile number, and your password.')).toBeVisible();
});

test('a new customer signs in with a mobile number and chooses a password', async ({ phone }) => {
  const mobile = `9${String(Date.now()).slice(-9)}`;
  const { password } = await firm.firm('POST', `/practice/portal/customers/${firm.company.id}/logins`, { fullName: 'Ravi Kumar', loginId: mobile });
  await signInOnPhone(phone, mobile, password);
  await expect(words(phone, 'Choose your own password')).toBeVisible();
  await box(phone, 'Choose your own password').fill('short');
  await tap(phone, 'Sign in');
  await box(phone, 'Choose your own password').fill('My-own-shop-26');
  await box(phone, 'Type the new password again').fill('My-own-shop-27');
  await tap(phone, 'Sign in');
  await expect(words(phone, 'The two passwords are not the same.')).toBeVisible();
  await box(phone, 'Type the new password again').fill('My-own-shop-26');
  await tap(phone, 'Sign in');
  await expect(words(phone, 'Hello, Ravi Kumar')).toBeVisible();
  await openTab(phone, 'Account');
  await expect(words(phone, new RegExp(mobile))).toBeVisible();
});

test('one phone and one computer at a time', async ({ phone, anotherPhone }) => {
  await signInOnPhone(phone, firm.customer.email);
  await expect(words(phone, /^Hello/)).toBeVisible();
  // Signing in on a computer leaves the phone alone.
  await new Api(firm.customer.email).signIn();
  await openTab(phone, 'Bills');
  await expect(words(phone, 'No bills match.')).toBeVisible();

  const second = await anotherPhone();
  await signInOnPhone(second, firm.customer.email);
  await expect(words(second, /^Hello/)).toBeVisible();
  await openTab(phone, 'Reports');
  await expect(words(phone, 'You were signed out because this account signed in somewhere else.')).toBeVisible();
});

test('Hindi, and signing out', async ({ phone }) => {
  await signInOnPhone(phone, firm.customer.email);
  await openTab(phone, 'Account');
  await choose(phone, 'हिन्दी');
  await expect(phone.getByText('Sign out')).toHaveCount(0);
  // The choice is kept.
  await phone.reload();
  await expect(words(phone, 'खाता')).toBeVisible();
  await choose(phone, 'English');
  await tap(phone, 'Sign out');
  await expect(words(phone, 'Sign out?')).toBeVisible();
  await seen(phone.getByRole('button', { name: 'Sign out', exact: true })).click();
  await expect(box(phone, 'Password')).toBeVisible();
  await phone.reload();
  await expect(box(phone, 'Password')).toBeVisible();
});

test('without internet the app says so, and goes on when it is back', async ({ phone }) => {
  await signInOnPhone(phone, firm.customer.email);
  await expect(words(phone, /^Hello/)).toBeVisible();
  await phone.route(`${API_URL}/**`, (route) => route.abort());
  await openTab(phone, 'Bills');
  await expect(button(phone, 'Try again')).toBeVisible();
  await phone.reload();
  await expect(words(phone, "Can't reach the server")).toBeVisible();
  await phone.unroute(`${API_URL}/**`);
  await tap(phone, 'Try again');
  await expect(words(phone, 'No bills match.').or(words(phone, /^Hello/))).toBeVisible();
});
