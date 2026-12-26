import { randomUUID } from 'node:crypto';

import type { Json } from '../support/api.ts';
import { askForDemo } from '../support/admin.ts';
import { TestCompany } from '../support/company.ts';
import { API_URL } from '../support/settings.mjs';
import { box, button, choose, expect, expectFits, openTab, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** The phone app as the admin of the platform sees it: what needs attention, stop and allow, plans, payments, enquiries, usage. */

const firm = useFirm();
const paying = new TestCompany();
const trying = new TestCompany();
const places: string[] = [];
test.afterAll(async ({ setup }) => {
  for (const place of places) await setup.must('DELETE', place);
});
test.beforeAll(async ({ setup, owner }) => {
  places.push(...(await Promise.all([paying.create(setup, owner.id, {}, 'accountant-manager'), trying.create(setup, owner.id, {}, 'accountant-manager')])));
  const plans: Json[] = (await setup.must('GET', '/admin/plans')).items;
  const plan = (name: string) => plans.find((p) => p.name === name && p.audience === 'company').id;
  await setup.must('POST', '/admin/subscriptions', { subjectType: 'company', subjectId: paying.id, planId: plan('Silver'), start: 'bill_now' });
  await setup.must('POST', '/admin/subscriptions', { subjectType: 'company', subjectId: trying.id, planId: plan('Silver'), start: 'trial' });
});
test.beforeEach(({ phone }, info) => signInOnPhone(phone, `autotest-setup${6 + info.parallelIndex}@example.com`));

test('the first screen says what needs attention and shows the income', async ({ phone }) => {
  await expect(words(phone, 'Needs your attention')).toBeVisible();
  await expect(words(phone, 'Monthly income')).toBeVisible();
  await expectFits(phone);
  await tap(phone, /website request.* to answer$/).catch(() => tap(phone, 'New enquiries'));
  await expect(words(phone, 'New enquiries')).toBeVisible();
});

test('marks a bill as paid', async ({ phone }) => {
  await openTab(phone, 'Plans');
  await box(phone, 'Search by bill number or customer').fill(paying.name);
  await tap(phone, new RegExp(`^${paying.name}`));
  await expectFits(phone);
  await tap(phone, 'Mark as paid');
  await tap(phone, 'Mark as paid');
  await expect(words(phone, 'Enter a reference.')).toBeVisible();
  await box(phone, 'Payment reference').fill('UTR 998877');
  await expectFits(phone);
  await tap(phone, 'Mark as paid');
  await expect(words(phone, /is marked as paid$/)).toBeVisible();
  await expect(button(phone, new RegExp(`^${paying.name}.*Paid`))).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Mark as paid' }).filter({ visible: true })).toHaveCount(0);
});

test('gives a trial more days, then another plan', async ({ phone }) => {
  await openTab(phone, 'Plans');
  await choose(phone, 'Customers');
  await box(phone, 'Search by customer or plan').fill(trying.name);
  await tap(phone, new RegExp(`^${trying.name}.*On trial`));
  await tap(phone, 'Extend the trial');
  await choose(phone, '30 days');
  await expectFits(phone);
  await tap(phone, 'Extend the trial');
  await expect(words(phone, 'The trial is 30 days longer')).toBeVisible();
  await tap(phone, 'Change the plan');
  await choose(phone, 'Gold');
  await expectFits(phone);
  await tap(phone, 'Change the plan');
  await expect(words(phone, /^(The plan is changed|The plan changes at the renewal)$/)).toBeVisible();
  await expect(words(phone, 'Gold')).toBeVisible();
});

test('stops an accounting firm and allows it again', async ({ phone, anotherPhone }) => {
  await openTab(phone, 'Firms');
  await box(phone, 'Search by firm name').fill(firm.name);
  await tap(phone, new RegExp(`^${firm.name}`));
  await expectFits(phone);
  await tap(phone, 'Stop this firm');
  await expect(words(phone, `Stop ${firm.name}?`)).toBeVisible();
  await tap(phone, 'Stop this firm');
  await expect(words(phone, `${firm.name} is stopped`)).toBeVisible();

  const accountant = await anotherPhone();
  await signInOnPhone(accountant, firm.accountant.email);
  await expect(words(accountant, `Hello, Accountant Phone`)).toBeHidden();

  await tap(phone, 'Allow this firm again');
  await expect(words(phone, `${firm.name} can work again`)).toBeVisible();
});

test('unlocks a person who typed a wrong password too often', async ({ phone, anotherPhone }) => {
  const email = firm.clerk.email;
  await expect(async () => {
    const answer = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify({ email, password: 'wrong-password' }) });
    expect(await answer.text()).toMatch(/LOCK/i);
  }).toPass();
  await openTab(phone, 'Users');
  await box(phone, 'Search by name, email or phone').fill(email);
  await tap(phone, new RegExp(`^Clerk Phone.*${email}.*Locked`, 's'));
  await expectFits(phone);
  await tap(phone, 'Unlock');
  await expect(words(phone, 'Clerk Phone is unlocked')).toBeVisible();
  const clerk = await anotherPhone();
  await signInOnPhone(clerk, email);
  await expect(words(clerk, 'Hello, Clerk Phone')).toBeVisible();

  // Stopped, the person is signed out at once. Allowed again, they can come back.
  await tap(phone, new RegExp(`^Clerk Phone.*${email}`, 's'));
  await tap(phone, 'Stop sign-in');
  await expect(words(phone, 'Stop Clerk Phone from signing in?')).toBeVisible();
  await tap(phone, 'Stop sign-in');
  await expect(words(phone, 'Clerk Phone can no longer sign in')).toBeVisible();
  await clerk.reload();
  await expect(box(clerk, 'Password')).toBeVisible();
  await tap(phone, new RegExp(`^Clerk Phone.*${email}.*Stopped`, 's'));
  await tap(phone, 'Allow sign-in');
  await expect(words(phone, 'Clerk Phone can sign in again')).toBeVisible();
});

test('follows up an enquiry from the website', async ({ phone }) => {
  const name = `Visitor ${Date.now().toString(36)}`;
  await askForDemo(name, 'Please show me the app on Monday');
  await tap(phone, 'New enquiries');
  await box(phone, 'Search by name, email or business').fill(name);
  await expect(words(phone, 'Please show me the app on Monday')).toBeVisible();
  // The list first shows everybody. The press must come after it is narrowed down.
  await expect(phone.getByRole('button', { name: 'Mark as contacted' }).filter({ visible: true })).toHaveCount(1);
  await expect(button(phone, 'Write to visitor@example.com')).toBeVisible();
  await expectFits(phone);
  await tap(phone, 'Mark as contacted');
  await expect(words(phone, 'Nothing matches.')).toBeVisible();
  await choose(phone, 'Contacted');
  await expect(words(phone, name)).toBeVisible();
});

test('shows which parts of the app people use', async ({ phone }) => {
  await tap(phone, 'What people use');
  await expect(words(phone, 'Parts of the app, most used first').or(words(phone, 'Nobody used the app in this time.'))).toBeVisible();
  await choose(phone, '7 days');
  await choose(phone, 'Accountants');
  await expectFits(phone);
});
