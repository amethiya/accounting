import { addLine, confirm, download, finish, main, openWindow, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Entry rules, memo entries, auditor\'s lock and printing', () => {
  test.describe.configure({ mode: 'serial' });
  const company = useCompany({}, async (c) => {
    await c.bank();
    await c.customer('Asha Stores');
    await c.supplier('Bharat Supply');
    await c.item('Chair', { openingStock: '50', openingStockRate: '900', saleRate: '1500' });
  });

  test('a rule stops an invoice without a narration, and the last price is shown on the next one', async ({ page }) => {
    await page.goto('/settings/entry-rules');
    await main(page).getByRole('checkbox', { name: /A narration is needed/ }).check();
    await press(main(page), /^Save changes/);
    await expect(page.getByText(/saved/i).first()).toBeVisible();

    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await addLine(page, 1, 'Chair', '2', '1450');
    await press(main(page), /post/i);
    await page.getByRole('dialog').getByRole('button', { name: 'Post invoice', exact: true }).click();
    await expect(page.getByText(/Write a narration first/).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(main(page)).toContainText('This invoice cannot be posted yet');
    await press(main(page), 'Edit');
    await main(page).getByRole('textbox', { name: /^Notes/ }).fill('Two chairs');
    await saveAndPost(page);

    await page.goto('/sales/invoices/new');
    await pick(main(page), 'Customer', 'Asha Stores');
    await pick(main(page), 'Item, line 1', 'Chair');
    await press(main(page), /Last: .*1,450\.00/);
    await expect(page.getByRole('dialog')).toContainText('Asha Stores');
  });

  test('a memo entry changes no balance until it is put in the books', async ({ page }) => {
    await page.goto('/accounting/memos/new');
    await pick(main(page), 'Ledger, line 1', 'Rent');
    await type(main(page), 'Debit, line 1', '7000');
    await pick(main(page), 'Ledger, line 2', 'Cash');
    await type(main(page), 'Credit, line 2', '7000');
    await press(main(page), 'Save memo');
    await expect(main(page)).toContainText('Waiting');
    expect((await company.get('/accounting/vouchers?type=journal')).data).toHaveLength(0);
    await press(main(page), 'Put in the books');
    await confirm(page, 'Put in the books');
    await expect(main(page)).toContainText('7,000.00');
    expect((await company.get('/accounting/vouchers?type=journal&status=draft')).data).toHaveLength(1);
  });

  test('a payment by cheque: print the slip and the cheque', async ({ page }) => {
    await page.goto('/banking/payments/new');
    await pick(main(page), /^Paid to/, 'Bharat Supply');
    await type(main(page), 'Amount', '2500');
    await main(page).getByRole('radio', { name: 'Cheque' }).click();
    await type(main(page), /cheque (no|number)/i, '000123');
    await saveAndPost(page);
    await page.goto('/banking/payments');
    await row(main(page), 'Bharat Supply').getByText('PV/').click();
    await press(main(page), 'Print, preview or download');
    const slip = await download(page, () => page.getByRole('menuitem', { name: 'Download' }).click());
    expect(slip.suggestedFilename()).toMatch(/\.pdf$/);

    const window = await openWindow(page, 'Print cheque');
    await expect(window).toContainText('Two Thousand Five Hundred');
    await expect(window.getByRole('textbox', { name: 'Pay to' })).toHaveValue('Bharat Supply');
  });

  test('what the auditor locked stays shut until the audit password opens it', async ({ page }) => {
    await page.goto('/accounting/settings');
    const password = await openWindow(page, 'Set audit password');
    await type(password, 'New audit password', 'Audit#2026');
    await type(password, 'Type it again', 'Audit#2026');
    await finish(password, 'Save password');
    const lock = await openWindow(page, 'Lock as audited');
    await lock.getByLabel('Lock through').fill('2026-03-31');
    await type(lock, 'Audit password', 'Audit#2026');
    await finish(lock, 'Lock');
    await expect(main(page)).toContainText('All entries through 31-03-2026');
    const [rent, cash] = [await company.ledgerId('Rent'), await company.ledgerId('Cash')];
    const refused = await company.try('POST', '/accounting/vouchers', {
      type: 'journal', date: '2025-06-01', post: true, confirmed: true,
      lines: [{ ledgerId: rent, debit: '10', credit: '0' }, { ledgerId: cash, debit: '0', credit: '10' }],
    });
    expect(refused.body.error.reason).toBe('ACCOUNTING_AUDIT_LOCKED');
  });
});
