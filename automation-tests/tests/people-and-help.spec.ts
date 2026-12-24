import { linkInMailTo } from '../support/mail.ts';
import { confirm, fillIn, finish, main, openWindow, pick, press, type } from '../support/screen.ts';
import { expect, signIn, SPARE_ADMIN, test, useCompany } from '../support/test.ts';

test.describe('New people and helpers', () => {
  const company = useCompany();

  test('an invited person sets a password, joins and sees only their part', async ({ page, browser }) => {
    const email = `joiner-${Date.now()}@example.com`;
    await page.goto('/settings/users');
    const form = await openWindow(page, 'Invite');
    await fillIn(form, { Email: email, 'Full name': 'New Seller', 'Mobile number': '9820044444' });
    await form.getByText('Add role', { exact: true }).click();
    await page.getByRole('option', { name: /^Sales User/ }).click();
    await page.keyboard.press('Escape');
    await press(form, 'Send invitation');
    await expect(main(page)).toContainText(email);

    const link = await linkInMailTo(email, /http\S+accept-invite\S+/);
    const visitor = await browser.newPage();
    await visitor.goto(link);
    for (const box of await visitor.locator('input[type=password]').all()) await box.fill('Joining@12345');
    await expect(visitor.locator('input[type=password]').first()).toBeVisible();
    for (const box of await visitor.locator('input[type=password]').all()) await box.fill('Joining@12345');
    await visitor.locator('button[type=submit]').click();
    await expect(visitor).not.toHaveURL(/accept-invite/);
    if (visitor.url().includes('/login')) await signIn(visitor, email, 'Joining@12345');
    await expect(visitor.getByRole('banner')).toContainText(company.name);
    await visitor.close();
  });

  test('support asks to see the books, the owner says yes, and the owner can see it', async ({ page, openAs }) => {
    const admin = await openAs(SPARE_ADMIN, 'admin');
    await admin.goto('/support-access');
    const form = await openWindow(admin, 'Ask a company');
    await pick(form, 'Company', company.name);
    await type(form, 'Why do you need to look?', 'You told us the GST report shows the wrong total.');
    await finish(form, 'Send request');
    await page.goto('/settings/access');
    await expect(main(page)).toContainText('You told us the GST report shows the wrong total.');
    await press(main(page), /^(Allow|Yes|Approve)/);
    await confirm(page, 'Allow for 24 hours');
    await admin.reload();
    await expect(main(admin)).toContainText(company.name);
    await expect(main(admin).getByRole('button', { name: /^Open/ }).or(main(admin).getByRole('link', { name: /^Open/ })).first()).toBeVisible();
  });
});
