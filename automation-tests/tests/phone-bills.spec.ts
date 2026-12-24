import { dayFromToday, today, type TestCompany } from '../support/company.ts';
import { button, choose, expect, openTab, seen, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** Money still open on the phone: only what is really unpaid and late counts as overdue. */

let paid = '';
let half = '';
const books = async (company: TestCompany) => {
  const [buyer, desk, cash] = await Promise.all([company.customer('Asha Stores'), company.item('Office Desk'), company.ledgerId('Cash')]);
  // 1,180 each with GST.
  const sell = (dueInDays: number) => company.invoice(buyer.id, desk.id, '1', '1000', { date: dayFromToday(-40), dueDate: dayFromToday(dueInDays) });
  await sell(20);
  await sell(-10);
  const halfPaid = await sell(-10);
  const fullyPaid = await sell(-10);
  const allocations = [
    { targetType: 'sales_invoice', targetId: fullyPaid.id, amount: '1180' },
    { targetType: 'sales_invoice', targetId: halfPaid.id, amount: '500' },
  ];
  const receipt = { date: today(), cashBankLedgerId: cash, instrument: 'cash', counterparty: { kind: 'party', partyId: buyer.id }, amount: '1680', allocations };
  await company.post('/banking/receipts', { ...receipt, post: true, confirmed: true });
  half = halfPaid.number;
  paid = fullyPaid.number;
};
const firm = useFirm({ books });

test('the overdue list leaves out what is paid or not due yet', async ({ phone }) => {
  await signInOnPhone(phone, firm.customer.email);
  // 1,180 + 680 late, and 1,180 not due yet.
  await expect(words(phone, '₹1,860 overdue')).toBeVisible();
  await openTab(phone, 'Bills');
  await choose(phone, 'Invoices to collect');
  const rows = phone.getByRole('button', { name: /Asha Stores/ }).filter({ visible: true });
  await expect(rows).toHaveCount(4);
  await expect(button(phone, new RegExp(paid))).toContainText('Paid');
  await seen(phone.getByRole('switch', { name: 'Overdue only' })).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: paid })).toHaveCount(0);
  await expect(button(phone, new RegExp(half))).toContainText('₹680.00 left');
  await tap(phone, new RegExp(half));
  await expect(words(phone, 'Partly paid')).toBeVisible();
  await expect(words(phone, '₹680.00')).toBeVisible();
});
