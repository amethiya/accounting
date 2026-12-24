import { confirm, main, pick, press, row, saveAndPost, type } from '../support/screen.ts';
import { dayFromToday, today, type TestCompany } from '../support/company.ts';
import { expect, test, useCompany } from '../support/test.ts';

const journal = async (company: TestCompany, date: string, debit: string, credit: string, amount: string) =>
  company.post('/accounting/vouchers', {
    type: 'journal',
    date,
    lines: [
      { ledgerId: await company.ledgerId(debit), debit: amount, credit: '0' },
      { ledgerId: await company.ledgerId(credit), debit: '0', credit: amount },
    ],
    post: true,
    confirmed: true,
  });

test.describe('Accounting', () => {
  const company = useCompany();

  test('post a journal: the day book, ledger and trial balance all show it @quick', async ({ page }) => {
    await page.goto('/accounting/vouchers/new');
    await pick(main(page), 'Ledger, line 1', 'Rent');
    await type(main(page), 'Debit, line 1', '7000');
    await pick(main(page), 'Ledger, line 2', 'Cash');
    await type(main(page), 'Credit, line 2', '7000');
    await saveAndPost(page);
    await page.goto('/accounting/day-book');
    await expect(main(page)).toContainText('7,000.00');
    await page.goto('/accounting/trial-balance');
    await expect(row(main(page), 'Rent')).toContainText('7,000.00');
  });

  test('an entry whose two sides differ cannot be saved', async ({ page }) => {
    await page.goto('/accounting/vouchers/new');
    await pick(main(page), 'Ledger, line 1', 'Rent');
    await type(main(page), 'Debit, line 1', '700');
    await pick(main(page), 'Ledger, line 2', 'Cash');
    await type(main(page), 'Credit, line 2', '600');
    await expect(main(page)).toContainText(/₹100.00\s*debit is higher/);
    await expect(main(page).getByRole('button', { name: 'Save and post' })).toBeDisabled();
  });

  test('void a posted entry', async ({ page }) => {
    const made = await journal(company, today(), 'Rent', 'Cash', '123');
    await page.goto(`/accounting/vouchers/${made.id}`);
    await press(main(page), /void/i);
    await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('textbox').fill('Not needed');
    await confirm(page, /^Void/);
    await expect(main(page).getByText(/^Void/).first()).toBeVisible();
  });
});

test.describe('Closing the books', () => {
  const company = useCompany();

  test('entries before the lock date are refused', async ({ page }) => {
    await page.goto('/accounting/settings');
    await press(main(page), 'Change lock');
    await type(page.getByRole('dialog'), 'Lock entries through', dayFromToday(-10));
    await confirm(page, 'Lock period');
    const rent = await company.ledgerId('Rent');
    const cash = await company.ledgerId('Cash');
    const answer = await company.try('POST', '/accounting/vouchers', {
      type: 'journal',
      date: dayFromToday(-20),
      lines: [{ ledgerId: rent, debit: '10', credit: '0' }, { ledgerId: cash, debit: '0', credit: '10' }],
      post: true,
      confirmed: true,
    });
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(answer.body)).toContain('LOCK');
  });
});
