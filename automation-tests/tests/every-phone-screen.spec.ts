import type { Page } from '@playwright/test';

import type { TestCompany } from '../support/company.ts';
import { button, choose, expect, expectFits, openTab, signInOnPhone, test, useFirm, words } from '../support/phone.ts';

/** Opens every screen in both languages: nothing crashes, nothing fails to load, no word runs off a small phone. */

const books = async (company: TestCompany) => {
  const [buyer, seller, desk] = await Promise.all([
    company.customer('Shri Venkateshwara Wholesale Traders and Sons Private Limited'),
    company.supplier('Teak Suppliers'),
    company.item('Height Adjustable Standing Desk with Cable Tray, Walnut, 1600 mm'),
  ]);
  await company.bill(seller.id, desk.id, '100', '98765.43');
  await company.invoice(buyer.id, desk.id, '75', '123456.78');
};
const firm = useFirm({ books }, async (made) => {
  const [year] = (await made.books('GET', '/sign-offs/choices')).years;
  await made.books('POST', '/sign-offs', { kind: 'year_accounts', period: year.period });
  await made.sendForApproval('Rent', '1234567.89');
  await made.firm('POST', '/practice/tasks', { title: 'File the GST return', companyId: made.company.id });
});

const REPORTS = [
  'sales_register', 'item_wise_sales', 'customer_summary', 'receivables', 'payables', 'profit_and_loss', 'balance_sheet', 'cash_flow',
  'stock_summary', 'low_stock', 'purchase_register', 'expense_category_summary', 'trial_balance',
];
const ACCOUNT = { English: 'Account', हिन्दी: 'खाता' };
for (const language of ['English', 'हिन्दी'] as const) {
  test(`a customer's screens in ${language}`, async ({ phone }) => {
    await signInOnPhone(phone, firm.customer.email);
    await openTab(phone, 'Account');
    await choose(phone, language);
    await expect(words(phone, ACCOUNT[language])).toBeVisible();
    await expectFits(phone);
    test.slow();
    await visit(phone, ['', '/papers', '/bills', '/reports', '/send', '/alerts', '/sign-offs', '/workspace', '/new-bill', '/owed']);
    await visit(phone, REPORTS.map((report) => `/report/${report}`));
  });

  test(`an accountant's screens in ${language}`, async ({ phone }) => {
    await signInOnPhone(phone, firm.accountant.email);
    await openTab(phone, 'Account');
    await choose(phone, language);
    await expect(words(phone, ACCOUNT[language])).toBeVisible();
    await expectFits(phone);
    await visit(phone, ['', '/papers', '/approvals', '/tasks', '/customers', '/workspace', '/alerts', '/gst-status', '/nudge', '/notices', '/new-notice']);
  });

  test(`an admin's screens in ${language}`, async ({ phone }, info) => {
    await signInOnPhone(phone, `autotest-setup${6 + info.parallelIndex}@example.com`);
    await openTab(phone, 'Account');
    await choose(phone, language);
    await expect(words(phone, ACCOUNT[language])).toBeVisible();
    await expectFits(phone);
    await visit(phone, ['', '/firms', '/users', '/plans', '/plans?show=customers', '/enquiries', '/usage', '/workspace', '/alerts']);
  });
}

async function visit(page: Page, paths: string[]): Promise<void> {
  for (const path of paths) {
    await test.step(path || '/', async () => {
      const refused: string[] = [];
      const note = (response: { status: () => number; url: () => string }) => void (response.status() >= 400 && refused.push(`${response.status()} ${response.url()}`));
      page.on('response', note);
      await page.goto(new URL(path || '/', page.url()).href);
      await page.waitForLoadState('networkidle');
      page.off('response', note);
      expect(refused).toEqual([]);
      await expect(button(page, /^(Try again|फिर से कोशिश करें)$/)).toHaveCount(0);
      if (process.env.PHONE_PICTURES) await page.screenshot({ path: `${process.env.PHONE_PICTURES}/${test.info().title}${path.replaceAll(/[/?=]/g, '-')}.png` });
      await expectFits(page);
    });
  }
}
