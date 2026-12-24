import type { Page } from '@playwright/test';

import { main } from '../support/screen.ts';
import { Api } from '../support/api.ts';
import { ADMIN_URL, PASSWORD } from '../support/settings.mjs';
import { demoUser, expect, openCompany, test, useCompany } from '../support/test.ts';

/** A closed screen either says so or sends the person back to their own home screen. */
async function expectClosed(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('main').getByRole('heading', { level: 1 }).or(page.getByText("You don't have access to this area")).first()).toBeVisible();
  const sentAway = new URL(page.url()).pathname !== path;
  if (!sentAway) await expect(main(page), `${path} must be closed`).toContainText("You don't have access to this area");
}

// What each role must be able to open, and what must stay closed.
const ROLES: { role: string; opens: string[]; closed: string[]; client?: string }[] = [
  { role: 'accountant-manager', opens: ['/sales/invoices', '/accounting/vouchers', '/reports/profit-and-loss'], closed: ['/practice/clients'] },
  { role: 'auditor', opens: ['/reports/balance-sheet', '/accounting/day-book'], closed: ['/sales/invoices/new', '/banking/payments/new'] },
  { role: 'sales-user-2', opens: ['/sales/invoices'], closed: ['/purchase/bills', '/banking/payments', '/reports/profit-and-loss', '/gst'] },
  { role: 'article-intern', opens: ['/sales/invoices'], closed: ['/settings/users'], client: 'Demo Company A' },
];

for (const { role, opens, closed, client } of ROLES) {
  test.describe(`Role ${role}`, () => {
    test.use({ person: demoUser(role) });
    test.beforeEach(async ({ page }) => {
      if (!client) return;
      // Somebody of an accounting firm starts in the firm, and opens a client's books first.
      await page.goto('/');
      await openCompany(page, client);
    });
    test(`can open ${opens.join(', ')}`, async ({ page }) => {
      for (const path of opens) {
        await page.goto(path);
        await expect(main(page).getByRole('heading', { level: 1 }), path).toBeVisible();
      }
    });
    test(`cannot open ${closed.join(', ')} @quick`, async ({ page }) => {
      for (const path of closed) await expectClosed(page, path);
    });
  });
}

test.describe('One company can never see another', () => {
  const company = useCompany();

  test("a stranger is refused another company's customers and invoices @quick", async () => {
    const customer = await company.customer('Private Customer');
    const stranger = new Api(demoUser('d-owner'));
    await stranger.signIn();
    for (const path of ['/masters/parties', `/masters/parties/${customer.id}`, '/sales/invoices', '/reports/profit-and-loss', '/settings']) {
      const answer = await stranger.send('GET', path, undefined, { 'x-company-id': company.id });
      expect([403, 404], path).toContain(answer.status);
    }
  });

  test('a business owner cannot open the admin portal', async ({ browser }) => {
    const page = await browser.newPage();
    await page.goto(`${ADMIN_URL}/login`);
    await page.getByLabel(/^Email/).fill(demoUser('d-accountant'));
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(main(page)).toContainText("This account can't use the admin portal");
    await page.close();
  });
});
