import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { dayFromToday } from '../support/company.ts';
import { download, main, press, row } from '../support/screen.ts';
import { REPO_DIR } from '../support/settings.mjs';
import { expect, readerRuns, test, useCompany } from '../support/test.ts';

const SAMPLES = join(REPO_DIR, 'Backend', 'api', 'tests', 'fixtures', 'imports');
const RECEIPT = join(REPO_DIR, 'Backend', 'parser', 'tests', 'fixtures', 'receipts', 'R1_digital_intrastate.pdf');

test.describe('Old books', () => {
  useCompany();

  test('bring in books from Tally', async ({ page }) => {
    await page.goto('/import-books');
    await main(page).locator('input[type=file]').first().setInputFiles([join(SAMPLES, 'tally-masters.xml'), join(SAMPLES, 'tally-daybook.xml')]);
    // What the sample files hold: opening balances of 1,85,000 on both sides and 6 entries.
    await expect(main(page)).toContainText('What will come in', { timeout: 60_000 });
    await expect(main(page)).toContainText('Opening debit total₹1,85,000.00');
    await expect(main(page)).toContainText('Opening credit total₹1,85,000.00');
    await expect(main(page)).toContainText('Total of all entries₹65,840.00');
    // One entry of the sample is wrong on purpose. The app must find it and must not bring it in quietly.
    await expect(main(page).getByRole('button', { name: 'Bring in my books' })).toBeDisabled();
    await main(page).getByRole('checkbox', { name: /^Leave out 1 row/ }).click();
    await press(main(page), 'Bring in my books');
    await expect(main(page).getByRole('button', { name: /undo/i })).toBeVisible({ timeout: 60_000 });
    await page.goto('/masters/ledgers');
    await main(page).getByRole('searchbox').fill('Verma');
    await expect(row(main(page), 'Verma Suppliers').or(main(page).getByText('Verma')).first()).toBeVisible();
  });
});

test.describe('Books for other software', () => {
  useCompany({}, async (c) => {
    const customer = await c.customer('Export Customer');
    const pen = await c.item('Pen');
    await c.invoice(customer.id, pen.id, '1', '100');
  });

  test('download the books as a Tally file', async ({ page }) => {
    await page.goto('/export-books');
    const file = await download(page, () => press(main(page), 'Download'));
    expect(file.suggestedFilename()).toMatch(/\.xml$/);
    const text = readFileSync(await file.path());
    const words = text.toString(text[0] === 0xff ? 'utf16le' : 'utf8');
    expect(words).toContain('Export Customer');
  });
});

test.describe('Receipts and late payments', () => {
  useCompany({}, async (c) => {
    const customer = await c.customer('Late Payer', { phone: '9820033333' });
    const pen = await c.item('Pen');
    await c.invoice(customer.id, pen.id, '10', '100', { date: dayFromToday(-40), dueDate: dayFromToday(-35) });
  });

  test('a receipt is read and offered as an expense', async ({ page }) => {
    test.skip(!(await readerRuns()), 'The document reader is not installed. See README.md.');
    await page.goto('/expenses/receipts');
    await main(page).locator('input[type=file]').first().setInputFiles(RECEIPT);
    await expect(main(page)).toContainText('Total₹5,900.00', { timeout: 60_000 });
    await expect(main(page)).toContainText('CGST₹450.00');
  });

  test('a late invoice is in the right age group', async ({ page }) => {
    await page.goto('/outstanding/receivables');
    await expect(row(main(page), 'Late Payer')).toContainText('₹1,180.00');
    await expect(main(page)).toContainText(/31-60 days\s*₹1,180\.00/);
  });
});
