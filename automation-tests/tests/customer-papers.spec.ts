import type { Page } from '@playwright/test';

import { month, paper, PHOTO, useCustomer } from '../support/customer.ts';
import { confirm, download, main, press, row, type } from '../support/screen.ts';
import { expect, test } from '../support/test.ts';

test.describe('Customer portal: papers', () => {
  const customer = useCustomer();
  const open = (openAs: (email: string) => Promise<Page>) => openAs(customer.mobile);

  /** Sends files of one kind from the home page, the way a customer does. */
  async function send(page: Page, kind: string, files: { name: string; mimeType: string; buffer: Buffer }[], note?: string): Promise<void> {
    await page.goto('/');
    await press(main(page), kind);
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles(files);
    if (note) await type(form, 'Note', note);
    await press(form, /^Send \d/);
    await expect(form).toBeHidden();
  }

  test('the home page says who gets the papers and offers one button for each kind @quick', async ({ openAs }) => {
    const page = await open(openAs);
    await page.goto('/');
    await expect(main(page)).toContainText(`Send papers to ${customer.firmName}`);
    for (const kind of ['Sales bills', 'Purchase bills', 'Expense receipts', 'Bank statements', 'Other papers']) {
      await expect(main(page).getByRole('button', { name: kind, exact: true }).first()).toBeVisible();
    }
  });

  test('a customer sends a bill and a photo, and the accountant gets them', async ({ openAs }) => {
    const page = await open(openAs);
    await send(page, 'Purchase bills', [paper('steel.pdf'), { name: 'counter.png', mimeType: 'image/png', buffer: PHOTO }], 'Two bills from Mehta');
    await page.goto('/papers');
    await expect(row(main(page), 'steel.pdf')).toContainText('Purchase bills');
    await expect(row(main(page), 'counter.png')).toContainText('Sent');

    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/papers');
    await expect(row(main(accountant), 'steel.pdf')).toContainText(customer.name);
    await expect(row(main(accountant), 'steel.pdf')).toContainText('New');
  });

  test('every file that cannot be sent is named with its own reason', async ({ openAs }) => {
    const page = await open(openAs);
    await page.goto('/');
    await press(main(page), 'Sales bills');
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([
      { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
      { name: 'nothing.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
      { name: 'huge.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(11 * 1024 * 1024, 65) },
      paper('good.pdf'),
    ]);
    const problems = form.getByRole('alert');
    await expect(problems).toContainText("setup.exe is a type we can't take.");
    await expect(problems).toContainText('nothing.pdf is empty.');
    await expect(problems).toContainText('huge.pdf is larger than 10 MB.');
    await expect(form.getByRole('list', { name: 'Files to send' })).toContainText('good.pdf');
    await expect(form.getByRole('button', { name: 'Send 1 file' })).toBeVisible();
    await press(form, 'Take out good.pdf');
    await expect(form.getByRole('list', { name: 'Files to send' })).toHaveCount(0);
  });

  test('a file name with quotes, Hindi letters or a very long name arrives as it was', async ({ openAs }) => {
    const page = await open(openAs);
    const long = `${'long name '.repeat(24)}end.pdf`;
    await send(page, 'Other papers', [paper('rate "final" & 5% off.pdf'), paper('बिजली का बिल.pdf'), paper(long)]);
    await page.goto('/papers');
    await expect(main(page)).toContainText('rate "final" & 5% off.pdf');
    await expect(main(page)).toContainText('बिजली का बिल.pdf');
    const { data } = await customer.inBooks('GET', '/portal/uploads?pageSize=50');
    const stored = (data as { fileName: string }[]).find((f) => f.fileName.startsWith('long name'))!.fileName;
    expect(stored.length).toBeLessThanOrEqual(200);
    expect(stored).toMatch(/\.pdf$/);
  });

  test('the same file sent twice is kept once', async ({ openAs }) => {
    const page = await open(openAs);
    await send(page, 'Expense receipts', [paper('tea.pdf')]);
    await page.goto('/');
    await press(main(page), 'Expense receipts');
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([paper('tea.pdf')]);
    await press(form, 'Send 1 file');
    await expect(page.getByText('These files were sent before, so nothing was added.').first()).toBeVisible();
    await page.goto('/papers');
    await expect(main(page).getByRole('row').filter({ hasText: 'tea.pdf' })).toHaveCount(1);
  });

  test('a customer opens a paper, downloads it and takes it back', async ({ openAs }) => {
    const page = await open(openAs);
    await send(page, 'Sales bills', [paper('mistake.pdf')]);
    await page.goto('/papers');
    await row(main(page), 'mistake.pdf').getByRole('cell').nth(1).click();
    const viewer = page.getByRole('dialog').last();
    await expect(viewer).toContainText('mistake.pdf');
    // A browser without a PDF reader also downloads the preview, under a name of its own. That one does not count.
    const file = page.waitForEvent('download', (one) => one.suggestedFilename() === 'mistake.pdf');
    await press(viewer, 'Download');
    await file;
    await page.goto('/papers');
    await press(row(main(page), 'mistake.pdf'), /^More actions/);
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    await confirm(page, 'Remove');
    await expect(row(main(page), 'mistake.pdf')).toHaveCount(0);
  });

  test('several papers come down as one ZIP file', async ({ openAs }) => {
    const page = await open(openAs);
    await send(page, 'Sales bills', [paper('zip-one.pdf'), paper('zip-two.pdf')]);
    await page.goto('/papers');
    for (const name of ['zip-one.pdf', 'zip-two.pdf']) await row(main(page), name).getByRole('checkbox').check();
    const file = await download(page, () => press(page, 'Download as one ZIP'));
    expect(file.suggestedFilename()).toMatch(/\.zip$/);
  });

  test('the accountant asks for a paper again, and the customer sees why and sends it', async ({ openAs }) => {
    const page = await open(openAs);
    await send(page, 'Bank statements', [paper('dark.pdf')]);
    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/papers');
    await row(main(accountant), 'dark.pdf').getByRole('cell').nth(1).click();
    await press(accountant.getByRole('dialog').last(), 'Ask to send again');
    const ask = accountant.getByRole('dialog').last();
    await press(ask, 'Ask again');
    await expect(ask).toContainText('Write a short reason, so the customer knows what to fix.');
    await ask.getByRole('textbox').fill('The last page is too dark.');
    await press(ask, 'Ask again');
    await expect(accountant.getByText('Asked for 1 paper again').first()).toBeVisible();

    await page.goto('/');
    await expect(main(page)).toContainText('1 paper to send again');
    await expect(main(page)).toContainText('The last page is too dark.');
    await press(main(page), /^Send again/);
    const form = page.getByRole('dialog');
    await form.locator('input[type=file]').first().setInputFiles([paper('clear.pdf')]);
    await press(form, 'Send 1 file');
    await expect(form).toBeHidden();
    await page.goto('/papers');
    await expect(row(main(page), 'clear.pdf')).toContainText('Sent');
  });

  test('"What is sent" leaves out a paper that must be sent again', async ({ openAs }) => {
    const before = (await customer.inBooks('GET', '/portal/summary')).months.find((m: { period: string }) => m.period === month(1)).kinds.other;
    const page = await open(openAs);
    await page.goto('/papers');
    await press(main(page), 'Send papers');
    const form = page.getByRole('dialog');
    await form.getByRole('radio', { name: 'Other papers' }).check({ force: true });
    await form.locator('input[type=file]').first().setInputFiles([paper('counted.pdf')]);
    await press(form, 'Send 1 file');
    await expect(form).toBeHidden();
    const { data } = await customer.inBooks('GET', '/portal/uploads?pageSize=50');
    const sent = (data as { id: string; fileName: string; period: string }[]).find((f) => f.fileName === 'counted.pdf')!;
    const count = async () => (await customer.inBooks('GET', '/portal/summary')).months.find((m: { period: string }) => m.period === sent.period).kinds.other as number;
    const now = await count();
    expect(now).toBeGreaterThan(sent.period === month(1) ? before : 0);
    await customer.inBooks('POST', '/portal/uploads/status', { status: 'resend', ids: [sent.id], reason: 'Wrong month' });
    expect(await count()).toBe(now - 1);
  });

  test('on a phone the home page and the papers fit the screen', async ({ openAs }) => {
    const page = await open(openAs);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ['/', '/papers', '/papers/months', '/sign-offs', '/requests']) {
      await page.goto(path);
      await expect(main(page).getByRole('heading').first()).toBeVisible();
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(extra, `${path} is wider than the phone`).toBeLessThanOrEqual(0);
    }
  });
});
