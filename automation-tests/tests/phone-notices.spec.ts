import { dayFromToday } from '../support/company.ts';
import { box, button, choose, expect, expectFits, openTab, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** The phone app of an accountant: GST returns of all clients, reminding customers, tax notices. */

const month = dayFromToday(0).slice(0, 7);
const firm = useFirm({}, async ({ firm: ask }) => {
  await ask('PUT', '/practice/portal/month-list', { enabled: true, kinds: ['sales_bill', 'bank_statement'], dueDay: 5, startMonth: month });
});
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), Buffer.from(String(Date.now()))]) });

test.beforeEach(({ phone }) => signInOnPhone(phone, firm.accountant.email));

test('sees how far the GST returns of each client are', async ({ phone }) => {
  await tap(phone, 'GST returns of clients');
  await expect(words(phone, firm.company.name)).toBeVisible();
  await expect(words(phone, 'GSTR-3B')).toBeVisible();
  await expectFits(phone);
  await choose(phone, 'Done');
  await expect(words(phone, 'Nothing matches.')).toBeVisible();
  await choose(phone, 'Not started');
  await expect(words(phone, firm.company.name)).toBeVisible();
});

test('reminds every customer with papers missing in one press', async ({ phone, anotherPhone }) => {
  await tap(phone, 'Remind customers');
  await expect(button(phone, new RegExp(firm.company.name)).or(words(phone, firm.company.name)).first()).toBeVisible();
  await expectFits(phone);
  await tap(phone, 'Remind 1 customer');
  await tap(phone, 'Yes, remind them');
  await expect(words(phone, '1 customer is reminded')).toBeVisible();
  const customer = await anotherPhone();
  await signInOnPhone(customer, firm.customer.email);
  await expect(button(customer, /^Alerts, \d+ new/)).toBeVisible();
});

test('adds a tax notice with a photo, and records the reply', async ({ phone }) => {
  await tap(phone, 'Tax notices');
  await tap(phone, 'Add a notice');
  await tap(phone, new RegExp(firm.company.name));
  await tap(phone, 'Save the notice');
  await expect(words(phone, 'Choose the tax.')).toBeVisible();
  await expect(words(phone, 'Write what it is about.')).toBeVisible();
  await choose(phone, 'GST');
  await box(phone, 'What is it about?').fill('Difference in GSTR-3B for October');
  await box(phone, 'Reply by').fill(dayFromToday(-5).split('-').reverse().join('-'));
  await tap(phone, 'Save the notice');
  await expect(words(phone, 'This is before the day it was received.')).toBeVisible();
  await box(phone, 'Reply by').fill(dayFromToday(5).split('-').reverse().join('-'));
  await box(phone, 'Amount asked for').fill('12500.50');
  const chooser = phone.waitForEvent('filechooser');
  await tap(phone, 'Choose photos');
  await (await chooser).setFiles([photo('notice.png')]);
  await expectFits(phone);
  await tap(phone, 'Save the notice');

  await expect(words(phone, 'No papers yet. Add a photo of the notice.')).toBeHidden();
  await expect(words(phone, '₹12,500.50')).toBeVisible();
  await expect(button(phone, /\.(png|jpg)/)).toBeVisible();
  await expectFits(phone);
  await tap(phone, 'Record the reply');
  await tap(phone, 'Record the reply');
  await expect(words(phone, 'Write what was replied.')).toBeVisible();
  await box(phone, 'What was replied').fill('The difference was paid in November.');
  await tap(phone, 'Record the reply');
  await expect(words(phone, 'Our reply')).toBeVisible();
  await tap(phone, 'Back');
  await expect(words(phone, 'Tax notices')).toBeVisible();
});

test('the papers inbox leads to the reminders too', async ({ phone }) => {
  await openTab(phone, 'Papers');
  await expect(words(phone, 'Customer papers')).toBeVisible();
  await tap(phone, 'Remind customers');
  await expect(words(phone, 'Papers of which month?')).toBeVisible();
});
