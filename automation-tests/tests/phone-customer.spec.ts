import type { Locator, Page } from '@playwright/test';

import { dayFromToday, type TestCompany } from '../support/company.ts';
import { PHONE_URL } from '../support/settings.mjs';
import { box, button, choose, expect, expectFits, openTab, seen, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** The phone app as a customer of an accountant sees it: send papers, see what is missing, approve final figures. */

/** A company is asked for papers from the month it joined. */
const month = dayFromToday(0).slice(0, 7);
const monthName = (period: string): string => new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${period}-01T00:00:00Z`));

const books = async (company: TestCompany) => {
  const [buyer, seller, desk] = await Promise.all([company.customer('Asha Stores'), company.supplier('Teak Suppliers'), company.item('Office Desk')]);
  await company.bill(seller.id, desk.id, '10', '500');
  await company.invoice(buyer.id, desk.id, '2', '1000');
};
const firm = useFirm({ books }, async ({ firm: ask, books: ofCompany }) => {
  const [year] = (await ofCompany('GET', '/sign-offs/choices')).years;
  await ofCompany('POST', '/sign-offs', { kind: 'year_accounts', period: year.period, message: 'Please check the stock' });
  await ask('PUT', '/practice/portal/month-list', { enabled: true, kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5, startMonth: month });
});

/** The file button opens the phone's own file list, which a test fills in. */
async function pickFile(page: Page, source: string, ...files: { name: string; mimeType: string; buffer: Buffer }[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await tap(page, source);
  await (await chooser).setFiles(files);
}
const csv = (name: string, text = `date,amount\n2026-04-01,${Date.now()}`) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const figure = (page: Page, name: string): Locator => words(page, name).locator('xpath=..');
/** The part of the "Still needed" list about one month. */
const monthCard = (page: Page, period: string): Locator => seen(page.getByText(monthName(period), { exact: true }).locator('xpath=..'));

test.beforeEach(({ phone }) => signInOnPhone(phone, firm.customer.email));

test('the first screen shows the figures and what is still needed', async ({ phone }) => {
  await expect(words(phone, 'Hello, Customer Phone')).toBeVisible();
  await expect(words(phone, firm.company.name)).toBeVisible();
  await expect(words(phone, `Still needed: ${monthName(month)}`)).toBeVisible();
  // 2 desks at 1,000 with 18 % GST, and 10 desks at 500 from a supplier without GST.
  await expect(figure(phone, 'To collect')).toContainText('₹2,360');
  await expect(figure(phone, 'To pay')).toContainText('₹5,000');
  // Both are due today, so neither is late yet.
  await expect(figure(phone, 'To collect')).toContainText('Nothing overdue');
  await expect(figure(phone, 'To pay')).toContainText('Nothing overdue');
  await expectFits(phone);
});

test('sends papers, and the accountant has them at once', async ({ phone, anotherPhone }) => {
  await openTab(phone, 'Papers');
  await tap(phone, 'Send papers');
  await expect(words(phone, 'What are you sending?')).toBeVisible();
  await tap(phone, 'Send papers');
  await expect(words(phone, 'Choose what you are sending.')).toBeVisible();
  await choose(phone, 'Purchase bills');
  await tap(phone, 'Send papers');
  await expect(words(phone, 'Add at least one photo or file.')).toBeVisible();
  const files = [csv('april bills.csv'), csv('may bills.csv')];
  await pickFile(phone, 'Choose a file', ...files);
  await tap(phone, 'Take out may bills.csv');
  await box(phone, 'Note').fill('All bills of the shop');
  await expectFits(phone);
  await tap(phone, /^Send 1 /);
  await expect(words(phone, '1 file sent')).toBeVisible();

  // The same file again is noticed, not kept twice.
  await tap(phone, 'Send more papers');
  await choose(phone, 'Purchase bills');
  await pickFile(phone, 'Choose a file', files[0]!);
  await tap(phone, /^Send 1 /);
  await expect(words(phone, 'These files were sent before, so nothing was added.')).toBeVisible();

  const accountant = await anotherPhone();
  await signInOnPhone(accountant, firm.accountant.email);
  await openTab(accountant, 'Papers');
  await tap(accountant, /april bills\.csv/);
  await expect(words(accountant, 'Note: All bills of the shop')).toBeVisible();
  await expect(words(accountant, 'From Customer Phone')).toBeHidden();
  await tap(accountant, 'Ask to send again');
  await choose(accountant, 'Some pages are missing.');
  await tap(accountant, 'Ask again');
  await expect(words(accountant, 'Your customer is asked to send it again')).toBeVisible();

  // The customer stays signed in when the app is closed and opened again.
  await phone.goto(PHONE_URL);
  await tap(phone, 'Open papers');
  await expect(words(phone, 'Send these again')).toBeVisible();
  await tap(phone, /april bills\.csv/);
  await expect(words(phone, 'Why: Some pages are missing.')).toBeVisible();
});

test('refuses a file of a kind that can not be sent', async ({ phone }) => {
  await openTab(phone, 'Papers');
  await tap(phone, 'Send papers');
  await choose(phone, 'Purchase bills');
  await pickFile(phone, 'Choose a file', { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await tap(phone, /^Send 1 /);
  await expect(words(phone, "setup.exe is a type we can't take.")).toBeVisible();
});

test('says what is complete for a month, and can change that', async ({ phone }) => {
  await openTab(phone, 'Papers');
  const card = monthCard(phone, month);
  await card.getByRole('button', { name: 'Nothing this month' }).first().click();
  await expect(card.getByRole('button', { name: 'Change' }).first()).toBeVisible();
  await card.getByRole('button', { name: 'Change' }).first().click();
  await expect(card.getByRole('button', { name: 'Change' })).toHaveCount(0);
});

test('asks for a change in the final figures, then approves the new ones', async ({ phone }) => {
  await tap(phone, 'Read and approve');
  await tap(phone, /^Accounts of 2025-26.*Waiting/);
  await expect(words(phone, 'Please check the stock')).toBeVisible();
  await expectFits(phone);
  // Nothing can be approved unread.
  await expect(button(phone, 'Approve these figures')).toBeDisabled();
  await tap(phone, 'Something is wrong');
  await tap(phone, 'Send to the accountant');
  await expect(words(phone, 'Write at least 3 letters.')).toBeVisible();
  await box(phone, 'What should be changed').fill('The shop had stock left');
  await tap(phone, 'Send to the accountant');
  await expect(words(phone, 'Your accountant is told')).toBeVisible();
  await expect(words(phone, 'The shop had stock left')).toBeVisible();

  const [year] = (await firm.books('GET', '/sign-offs/choices')).years;
  await firm.books('POST', '/sign-offs', { kind: 'year_accounts', period: year.period });
  await phone.goto(PHONE_URL);
  await tap(phone, 'Read and approve');
  await tap(phone, /Waiting/);
  await seen(phone.getByRole('checkbox', { name: /I have read these figures/ })).click();
  await tap(phone, 'Approve these figures');
  await expect(words(phone, 'Approved. Your accountant is told.')).toBeVisible();
  await expect(words(phone, /^Approved by Customer Phone/)).toBeVisible();
});

test('reads the reports and the bills', async ({ phone }) => {
  await openTab(phone, 'Reports');
  await tap(phone, /^Receivables/);
  await expect(button(phone, /Asha Stores.*2,360\.00/)).toBeVisible();
  await expectFits(phone);
  await choose(phone, 'End of last year');
  await expect(words(phone, 'Nothing to show for these dates.')).toBeVisible();
  await tap(phone, 'Back');

  await openTab(phone, 'Bills');
  await expect(button(phone, /Teak Suppliers/)).toBeVisible();
  await seen(phone.getByRole('switch', { name: 'Overdue only' })).click();
  await expect(words(phone, 'No bills match.')).toBeVisible();
  await choose(phone, 'Invoices to collect');
  await box(phone, 'Search by name or number').fill('asha');
  await tap(phone, /Asha Stores/);
  await expect(words(phone, 'Still to collect')).toBeVisible();
  await expect(words(phone, 'Office Desk')).toBeVisible();
  await expectFits(phone);
});

test('keeps papers on the phone without internet, and sends them later', async ({ phone }) => {
  await openTab(phone, 'Papers');
  await expect(words(phone, 'Papers')).toBeVisible();
  await tap(phone, 'Send papers');
  await choose(phone, 'Bank statements');
  await phone.context().setOffline(true);
  await pickFile(phone, 'Choose a file', csv('no signal.csv'));
  await tap(phone, /^Send 1 /);
  await expect(words(phone, 'Kept on this phone')).toBeVisible();
  await expectFits(phone);
  await tap(phone, 'Back');
  await expect(words(phone, 'Waiting for the internet')).toBeVisible();
  await expect(words(phone, 'Waiting to be sent')).toBeVisible();
  await tap(phone, 'Send now');
  await expect(words(phone, 'Waiting to be sent')).toBeVisible();
  await phone.context().setOffline(false);
  await tap(phone, 'Send now');
  await expect(button(phone, /no signal\.csv/)).toBeVisible();
  await expect(words(phone, 'Waiting for the internet')).toBeHidden();
});
