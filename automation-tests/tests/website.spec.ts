import { main, row } from '../support/screen.ts';
import { SITE_URL } from '../support/settings.mjs';
import { demoUser, expect, test } from '../support/test.ts';

test.describe('Public website', () => {
  for (const [name, path] of [['home', '/'], ['features', '/features'], ['pricing', '/pricing'], ['how it works', '/how-it-works'], ['for accountants', '/for-accountants'], ['about', '/about'], ['contact', '/contact']] as const) {
    test(`the ${name} page opens${name === 'home' ? ' @quick' : ''}`, async ({ browser }) => {
      const page = await browser.newPage();
      await page.goto(SITE_URL + path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/not found|could not find/i);
      await page.close();
    });
  }

  test('a demo request from the website reaches the admin portal', async ({ browser, openAs }) => {
    const name = `Visitor ${Date.now()}`;
    const page = await browser.newPage();
    await page.goto(`${SITE_URL}/contact`);
    await page.getByLabel(/^(Your|Full)? ?name/i).fill(name);
    await page.getByLabel(/^Email|e-?mail/i).first().fill('visitor@example.com');
    for (const box of await page.getByRole('checkbox').all()) await box.check();
    await page.locator('form button[type=submit]').click();
    await expect(page.locator('form')).toHaveCount(0);
    await page.close();

    const admin = await openAs(demoUser('support-agent'), 'admin');
    await admin.goto('/website-leads');
    await expect(row(main(admin), name)).toContainText('New');
  });
});
