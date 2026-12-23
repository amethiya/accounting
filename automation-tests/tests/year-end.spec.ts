import { main, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Year-end closing', () => {
  const company = useCompany({}, async (c) => {
    const groups = await c.get('/masters/ledger-groups?pageSize=100');
    const capital = (groups.data ?? groups.items).find((group: { name: string }) => group.name === 'Capital Account');
    await c.post('/masters/ledgers', { name: 'Owner Capital', groupId: capital.id });
    const [rent, cash] = [await c.ledgerId('Rent'), await c.ledgerId('Cash')];
    await c.post('/accounting/vouchers', { type: 'journal', date: '2025-06-01', lines: [{ ledgerId: rent, debit: '1000', credit: '0' }, { ledgerId: cash, debit: '0', credit: '1000' }], post: true });
  });

  test('close 2025-26: the loss goes to capital and the year is locked', async ({ page }) => {
    await page.goto('/settings/company');
    await pick(main(page), /type of business|business type/i, /Proprietor/i);
    const saved = page.waitForResponse((answer) => answer.request().method() === 'PUT' && answer.url().includes('/profile'));
    await press(main(page), /^Save/);
    expect((await saved).ok()).toBe(true);

    await page.goto('/accounting/year-end');
    await row(main(page), '2025-26').getByRole('link').first().click();
    await expect(main(page)).toContainText('Nothing blocks closing this year');
    await expect(main(page)).toContainText(/Net result\s*Loss ₹1,000\.00/);
    for (const box of await main(page).getByRole('checkbox', { name: 'Reviewed' }).all()) {
      await box.click();
      await expect(box).toBeChecked();
    }
    await press(main(page), 'Continue');
    await expect(main(page)).toContainText("The full amount goes to the owner's capital.");
    await press(main(page), 'Continue');
    await expect(row(main(page), 'Owner Capital')).toContainText('₹1,000.00');
    await type(main(page), 'Type 2025-26 to confirm', '2025-26');
    await press(main(page), 'Close year');
    await expect(main(page).getByRole('button', { name: 'Close year' })).toHaveCount(0);

    await page.goto('/accounting/year-end');
    await expect(row(main(page), '2025-26')).toContainText('Closed');
    const [rent, cash] = [await company.ledgerId('Rent'), await company.ledgerId('Cash')];
    const late = await company.try('POST', '/accounting/vouchers', { type: 'journal', date: '2025-07-01', lines: [{ ledgerId: rent, debit: '5', credit: '0' }, { ledgerId: cash, debit: '0', credit: '5' }], post: true });
    expect(late.status, 'an entry in a closed year must be refused').toBeGreaterThanOrEqual(400);
  });
});
