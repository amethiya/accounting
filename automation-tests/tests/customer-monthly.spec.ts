import { month, paper, useCustomer } from '../support/customer.ts';
import { confirm, finish, main, openWindow, press, row } from '../support/screen.ts';
import { expect, test } from '../support/test.ts';

const label = (period: string) => new Date(`${period}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

test.describe('Customer portal: the monthly list of papers', () => {
  const last = month(1);
  const customer = useCustomer(async (c) => {
    await c.asFirm('PUT', '/practice/portal/month-list', { enabled: true, kinds: ['sales_bill', 'bank_statement'], dueDay: 5, startMonth: month() });
    // A list of their own, because the list of the firm starts with the month in which a customer came.
    await c.inBooks('PUT', '/portal/month-list', { mode: 'own', kinds: ['sales_bill', 'purchase_bill', 'bank_statement'], dueDay: 5, startMonth: month(1) });
  });
  const state = async (kind: string) => {
    const { months } = await customer.inBooks('GET', '/portal/months');
    return months.find((m: { period: string }) => m.period === last)?.items.find((i: { kind: string }) => i.kind === kind)?.state as string;
  };
  const button = (action: string, kind: string) => `${action}: ${kind}, ${label(last)}`;

  test('the accountant chooses what every customer must send', async ({ openAs }) => {
    const page = await customer.accountantTab(openAs);
    await page.goto('/practice/papers/months');
    const form = await openWindow(page, 'What we ask for');
    await expect(form.getByRole('checkbox', { name: 'Bank statements' })).toBeChecked();
    await form.getByRole('checkbox', { name: 'Expense receipts' }).check();
    await finish(form);
    await expect(page.getByText('The monthly list is saved').first()).toBeVisible();
    const saved = await customer.asFirm('GET', '/practice/portal/month-list');
    expect(JSON.stringify(saved)).toContain('"expense"');
  });

  test('a customer sends a bill, says "That is all", and nothing is asked any more', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers/months');
    await press(main(page), button('Send', 'Sales bills'));
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([paper('sale-1.pdf')]);
    await press(form, 'Send 1 file');
    await expect(form).toBeHidden();
    await press(main(page), button('That is all', 'Sales bills'));
    await expect(main(page)).toContainText('All sent');
    await expect.poll(() => state('sales_bill')).toBe('all');
  });

  test('"That is all" ends when the customer takes the only paper back', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers');
    await press(row(main(page), 'sale-1.pdf'), /^More actions/);
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await confirm(page, 'Remove');
    await expect.poll(() => state('sales_bill')).toBe('missing');
    await page.goto('/papers/months');
    await expect(main(page).getByRole('button', { name: button('Send', 'Sales bills') })).toBeVisible();
  });

  test('"That is all" ends when the accountant asks for the only paper again', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers/months');
    await press(main(page), button('Send', 'Sales bills'));
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([paper('sale-2.pdf')]);
    await press(form, 'Send 1 file');
    await expect(form).toBeHidden();
    await press(main(page), button('That is all', 'Sales bills'));
    await expect.poll(() => state('sales_bill')).toBe('all');
    const { data } = await customer.inBooks('GET', '/portal/uploads?pageSize=50');
    const sent = (data as { id: string; fileName: string }[]).find((f) => f.fileName === 'sale-2.pdf')!;
    await customer.inBooks('POST', '/portal/uploads/status', { status: 'resend', ids: [sent.id], reason: 'Not readable' });
    expect(await state('sales_bill')).toBe('missing');
  });

  test('the accountant can say "I have everything" without a paper in the app', async () => {
    await customer.inBooks('POST', '/portal/months/mark', { period: last, kind: 'purchase_bill', state: 'all' });
    expect(await state('purchase_bill')).toBe('all');
    await customer.inBooks('POST', '/portal/months/mark', { period: last, kind: 'purchase_bill', state: 'open' });
    expect(await state('purchase_bill')).toBe('missing');
  });

  test('a customer says there was nothing this month', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers/months');
    await press(main(page), button('Nothing this month', 'Purchase bills'));
    await expect.poll(() => state('purchase_bill')).toBe('none');
    await press(main(page), button('Change', 'Purchase bills'));
    await expect.poll(() => state('purchase_bill')).toBe('missing');
  });

  test('a bank statement completes its line by itself', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/papers/months');
    await press(main(page), button('Send', 'Bank statements'));
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([paper('statement.pdf')]);
    await press(form, 'Send 1 file');
    await expect(form).toBeHidden();
    await expect.poll(() => state('bank_statement')).toBe('all');
  });

  test('the accountant sends a reminder, and the customer gets an alert', async ({ openAs }) => {
    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/papers/months');
    await expect(row(main(accountant), customer.name)).toBeVisible();
    await press(row(main(accountant), customer.name), `Remind ${customer.name}`);
    await expect(accountant.getByText('Reminder sent to 1 customer').first()).toBeVisible();
    const page = await openAs(customer.mobile);
    await page.goto('/');
    await press(page.getByRole('banner'), /alert|notif/i);
    await expect(page.getByRole('dialog').last()).toContainText(/papers/i);
  });
});
