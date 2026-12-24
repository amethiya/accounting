import { askForDemo, test } from '../support/admin.ts';
import { linkInMailTo } from '../support/mail.ts';
import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { ADMIN_URL } from '../support/settings.mjs';
import { demoUser, expect, signIn } from '../support/test.ts';

const now = Date.now().toString(36);

test.describe('Admin portal: the platform team', () => {
  test('a new helper joins by e-mail, sees only their part, gets another role, and loses access', async ({ page, browser }) => {
    test.setTimeout(90_000);
    const email = `team-${now}@example.com`;
    await page.goto('/platform-users');
    const form = await openWindow(page, 'Invite');
    await press(form, 'Send invitation');
    await expect(form).toContainText('Choose at least one role.');
    await fillIn(form, { 'Full name': 'Meena Helper', Email: email, 'Mobile number': '9820033333' });
    await form.getByRole('checkbox', { name: 'Support Agent' }).check();
    await finish(form, 'Send invitation');

    const link = await linkInMailTo(email, /http\S+accept-invite\S+/);
    const helper = await browser.newPage();
    await helper.goto(link);
    await expect(helper.locator('input[type=password]').first()).toBeVisible();
    for (const box of await helper.locator('input[type=password]').all()) await box.fill('Helping@12345');
    await helper.locator('button[type=submit]').click();
    await expect(main(helper)).toContainText('Your work is in the admin portal.');
    await signIn(helper, email, 'Helping@12345', ADMIN_URL);

    const menu = helper.getByRole('navigation').first();
    await expect(menu).toContainText('Website requests');
    await expect(menu).not.toContainText('GST rules');
    await helper.goto(`${ADMIN_URL}/backups`);
    await expect(main(helper).getByRole('button', { name: /Make|Back up|Start/ })).toHaveCount(0);

    await page.goto('/platform-users');
    const person = main(page).getByRole('listitem').filter({ hasText: email });
    await press(person, 'Change roles');
    const roles = page.getByRole('dialog');
    await roles.getByRole('checkbox', { name: 'Support Agent' }).uncheck();
    await roles.getByRole('checkbox', { name: 'Billing' }).check();
    await finish(roles, 'Save roles');
    await expect(person).toContainText('Billing');

    await press(person, 'Remove access');
    await press(page.getByRole('alertdialog'), 'Remove access');
    await expect(person).toContainText('No access');
    await helper.goto(`${ADMIN_URL}/plans`);
    await expect(helper.getByRole('link', { name: 'Plans' })).toHaveCount(0);
    await helper.close();
  });

  test('a request from the website moves from New to Closed, and is deleted', async ({ page }) => {
    const name = `Request ${now}`;
    await askForDemo(name, 'We look after 40 shops.');
    await page.goto('/website-leads');
    await row(main(page), name).getByRole('cell').first().click();
    const request = page.getByRole('dialog');
    await expect(request).toContainText('We look after 40 shops.');
    await request.getByRole('radio', { name: 'Closed' }).click();
    await expect(page.getByText('Status updated', { exact: true })).toBeVisible();
    await press(request, 'Delete request');
    await press(page.getByRole('alertdialog'), 'Delete request');
    await expect(request).toBeHidden();
    await expect(row(main(page), name)).toHaveCount(0);
  });

  test('a partner sees its own account, and none of the pages of the platform team', async ({ openAs }) => {
    const partner = await openAs(demoUser('partner-admin'), 'admin');
    await partner.goto('/partners');
    await expect(main(partner)).toContainText('Demo Partner');
    await expect(main(partner)).not.toContainText('Demo Partner 2');
    for (const path of ['/firms', '/businesses', '/users', '/backups', '/gst-rules', '/ai', '/platform-users']) {
      await partner.goto(path);
      await expect(main(partner), path).toContainText(/cannot open|don't have access|do not have access|only the platform|no access|not found/i);
    }
  });
});

test.describe('Admin portal: brands and rules', () => {
  test('a brand is changed, archived and restored', async ({ page }) => {
    const name = `Look ${now}`;
    await page.goto('/branding/new');
    await type(main(page), 'Product name', name);
    await press(main(page), 'Create brand');
    await expect(page).toHaveURL(/\/branding\/[0-9a-f-]{36}$/);

    const product = main(page).getByRole('textbox', { name: 'Product name' });
    const save = main(page).getByRole('button', { name: 'Save changes' });
    await product.fill('');
    await expect(main(page)).toContainText('Enter a product name.');
    await expect(save).toBeDisabled();
    await product.fill(`${name} new`);
    await main(page).getByRole('radio', { name: 'Navy' }).or(main(page).getByRole('button', { name: 'Navy' })).first().click();
    await save.click();
    await expect(page.getByText('Brand saved', { exact: true })).toBeVisible();
    await page.reload();
    await expect(product).toHaveValue(`${name} new`);

    await press(main(page), 'Archive brand');
    await press(page.getByRole('alertdialog'), /^Archive/);
    await expect(main(page)).toContainText('This brand is archived and cannot be edited.');
    await press(main(page), 'Restore brand');
    await expect(main(page)).not.toContainText('This brand is archived');
  });

  test('a GST rule change is checked and shown again before it is added', async ({ page }) => {
    await page.goto('/gst-rules');
    const form = await openWindow(page, 'Add change');
    await press(form, 'Review');
    await expect(form).toContainText('Choose a rule.');
    await pick(form, /^Rule/, 'GSTR-9C turnover limit');
    await form.getByLabel(/New value/).fill('60000000');
    await form.getByLabel(/Effective from/).fill('2030-04-01');
    await type(form, /Source note/, 'Notification 1/2030, only a test');
    await press(form, 'Review');
    await expect(form).toContainText('Confirm this change');
    await expect(form).toContainText('01-04-2030');
    await press(form, 'Back');
    await expect(form.getByLabel(/New value/)).toHaveValue(/60000000|6,00,00,000/);
  });
});
