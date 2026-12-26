import { dayFromToday, TestCompany } from '../support/company.ts';
import { box, button, choose, expect, expectFits, seen, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** The phone app of someone who sells: make an invoice, let the buyer scan to pay, remind who owes money. */

const shop = new TestCompany();
/** Whose books an accountant keeps: invoices go to the accountant first. */
const firm = useFirm({
  books: async (company) => {
    await Promise.all([company.customer('Firm Buyer'), company.item('Steel Shelf', { saleRate: '1000' })]);
  },
});

/** Ended afterwards, so that this person is asked to choose between companies nowhere else. */
let place = '';
test.afterAll(({ setup }) => setup.must('DELETE', place));
test.beforeAll(async ({ setup, owner }) => {
  place = await shop.create(setup, owner.id, {}, 'accountant-manager');
  const settings = await shop.get('/settings');
  await shop.put('/settings/print', {
    expectedVersion: settings.version, paperSize: 'a4', showLogo: true, showBankDetails: false, bankAccountId: null, showSignature: false,
    signatoryLabel: null, terms: null, footer: null, watermarkPendingReview: false, upiId: 'shop.test@okbank',
  });
  const [late, desk] = await Promise.all([shop.customer('Late Payer Stores', { phone: '9820011223', email: 'late@example.com' }), shop.item('Office Desk', { saleRate: '2500' })]);
  await shop.post('/purchase/bills', { supplierId: (await shop.supplier('Wood Works')).id, date: dayFromToday(-50), supplierBillNumber: 'WW-1', lines: [{ itemId: desk.id, quantity: '50', rate: '900', taxRateId: (await shop.get(`/masters/items/${desk.id}`)).taxRateId }], post: true, confirmed: true });
  await shop.invoice(late.id, desk.id, '2', '1000', { date: dayFromToday(-40), dueDate: dayFromToday(-10) });
});

test('makes an invoice for a new customer, and the buyer can scan to pay', async ({ phone, owner }) => {
  await signInOnPhone(phone, owner.email);
  await tap(phone, 'Make an invoice');
  await tap(phone, 'Check the invoice');
  await expect(words(phone, 'Choose a customer.')).toBeVisible();

  await tap(phone, 'Choose a customer');
  await tap(phone, 'New customer');
  await tap(phone, 'Add customer');
  await expect(words(phone, 'Enter a name.')).toBeVisible();
  await box(phone, 'Name').fill('Walk-in Ravi');
  await box(phone, 'Phone number').fill('12');
  await tap(phone, 'Add customer');
  await expect(words(phone, 'Enter a full phone number.')).toBeVisible();
  await box(phone, 'Phone number').fill('98200 44556');
  await expectFits(phone);
  await tap(phone, 'Add customer');
  await expect(button(phone, /^Walk-in Ravi/)).toBeVisible();

  await tap(phone, 'Add an item');
  await box(phone, 'Search items').fill('desk');
  await tap(phone, /^Office Desk/);
  const quantity = seen(phone.getByLabel(/^Quantity/));
  await quantity.fill('0');
  await tap(phone, 'Check the invoice');
  await expect(words(phone, 'Enter a number above 0.')).toBeVisible();
  await quantity.fill('3');
  await expectFits(phone);
  await tap(phone, 'Check the invoice');

  // 3 desks at 2,500 with 18 % GST.
  await expect(words(phone, 'Is this right?')).toBeVisible();
  await expect(words(phone, '₹8,850.00')).toBeVisible();
  await expectFits(phone);
  // A change after looking at it goes into the same invoice, not into a second one.
  await tap(phone, 'Change');
  await seen(phone.getByLabel(/^Quantity/)).fill('2');
  await tap(phone, 'Check the invoice');
  await expect(words(phone, '₹5,900.00')).toBeVisible();
  await tap(phone, 'Confirm');
  await expect(words(phone, 'Confirm this invoice?')).toBeVisible();
  await tap(phone, 'Confirm');

  await expect(words(phone, 'Scan to pay ₹5,900.00')).toBeVisible();
  await expect(seen(phone.getByLabel('UPI payment code'))).toBeVisible();
  await expect(words(phone, 'shop.test@okbank')).toBeVisible();
  await expectFits(phone);
  const made = await shop.get('/sales/invoices?pageSize=100&search=Walk-in');
  expect((made.data ?? made.items).length).toBe(1);
});

test('asks for the GST rate when the item has none', async ({ phone, owner }) => {
  await shop.post('/masters/items', { name: 'Plain Chair', itemType: 'goods', hsnCode: '940179', unit: 'NOS' });
  await signInOnPhone(phone, owner.email);
  await tap(phone, 'Make an invoice');
  await tap(phone, 'Choose a customer');
  await tap(phone, /^Late Payer Stores/);
  await tap(phone, 'Add an item');
  await tap(phone, /^Plain Chair/);
  await seen(phone.getByLabel(/^Rate/)).fill('100');
  await tap(phone, 'Check the invoice');
  await expect(words(phone, 'Choose the GST rate.')).toBeVisible();
  await expectFits(phone);
  await choose(phone, 'GST 5%');
  await tap(phone, 'Check the invoice');
  await expect(words(phone, '₹105.00')).toBeVisible();
});

test('reminds a customer who is late, on WhatsApp and by email', async ({ phone, owner }) => {
  await signInOnPhone(phone, owner.email);
  await tap(phone, 'Who owes money');
  await box(phone, 'Search customers').fill('Late');
  await expect(button(phone, /^Late Payer Stores.*2,360\.00.*10 days late/s)).toBeVisible();
  await expectFits(phone);
  await tap(phone, /^Late Payer Stores/);
  await expect(words(phone, '₹2,360.00')).toBeVisible();
  await expectFits(phone);

  const opened = phone.waitForEvent('popup');
  await tap(phone, 'Open WhatsApp');
  const address = decodeURIComponent((await opened).url());
  expect(address).toContain('919820011223');
  expect(address).toContain('/shared/invoice');

  await box(phone, 'Email address').fill('not an address');
  await tap(phone, 'Send the email');
  await expect(words(phone, 'Enter an email address.')).toBeVisible();
  await box(phone, 'Email address').fill('late@example.com');
  await tap(phone, 'Send the email');
  await expect(words(phone, 'The reminder goes to late@example.com')).toBeVisible();
  // A second one right after it is asked about first.
  await tap(phone, 'Send the email');
  await expect(words(phone, 'Remind again?')).toBeVisible();
  await tap(phone, 'Cancel');
});

test('a customer of an accountant sends the invoice for approval instead', async ({ phone }) => {
  await signInOnPhone(phone, firm.customer.email);
  await tap(phone, 'Make an invoice');
  await tap(phone, 'Choose a customer');
  await tap(phone, 'Firm Buyer');
  await tap(phone, 'Add an item');
  await tap(phone, /^Steel Shelf/);
  await tap(phone, 'Check the invoice');
  await expect(words(phone, '₹1,180.00')).toBeVisible();
  await expect(button(phone, 'Confirm')).toHaveCount(0);
  await tap(phone, 'Send for approval');
  await tap(phone, 'Send for approval');
  await expect(words(phone, 'Pending review')).toBeVisible();
});
