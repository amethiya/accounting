import { join } from 'node:path';

import { today, type TestCompany } from '../support/company.ts';
import { box, button, expect, expectFits, openTab, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';
import { REPO_DIR } from '../support/settings.mjs';
import { readerRuns } from '../support/test.ts';

/** The phone app for someone who enters a company's bills, and sends them to the accountant for approval. */

const PHOTO = join(REPO_DIR, 'Backend', 'parser', 'tests', 'fixtures', 'receipts', 'R4_shop_receipt.png');
const books = async (company: TestCompany) => {
  const [seller, desk] = await Promise.all([company.supplier('Teak Suppliers'), company.item('Office Desk')]);
  // Saved, not posted: it still needs the accountant.
  await company.post('/purchase/bills', { supplierId: seller.id, date: today(), supplierBillNumber: 'TS-9', lines: [{ itemId: desk.id, quantity: '3', rate: '400' }] });
};
const firm = useFirm({ books });

test('sends a draft bill for approval, and reads why it came back', async ({ phone, anotherPhone }) => {
  await signInOnPhone(phone, firm.clerk.email);
  await openTab(phone, 'Bills');
  await tap(phone, /Teak Suppliers/);
  await expect(words(phone, 'Draft, no number yet')).toBeVisible();
  await tap(phone, 'Send for approval');
  await expect(words(phone, 'Send for approval?')).toBeVisible();
  await tap(phone, 'Send for approval');
  await expect(words(phone, 'Sent for approval')).toBeVisible();
  await expect(button(phone, 'Send for approval')).toHaveCount(0);
  await expectFits(phone);

  const accountant = await anotherPhone();
  await signInOnPhone(accountant, firm.accountant.email);
  await tap(accountant, 'Review now');
  await tap(accountant, /Teak Suppliers/);
  await expect(words(accountant, 'Office Desk')).toBeVisible();
  await expectFits(accountant);
  await tap(accountant, 'Send back');
  await box(accountant, 'What needs to change?').fill('The rate should be 450');
  await tap(accountant, 'Send back');
  await expect(words(accountant, 'Sent back')).toBeVisible();

  // Coming back to the list and opening the bill again shows the answer.
  await tap(phone, 'Back');
  await openTab(phone, 'Home');
  await openTab(phone, 'Bills');
  await tap(phone, /Teak Suppliers/);
  await expect(words(phone, 'The rate should be 450')).toBeVisible();
});

test('adds a photo of a bill, which is read', async ({ phone }) => {
  test.skip(!(await readerRuns()), 'The document reader is not installed. See README.md.');
  await signInOnPhone(phone, firm.clerk.email);
  await tap(phone, 'Scan a bill for an expense');
  await expect(words(phone, 'Bills you add will show here.')).toBeVisible();
  const chooser = phone.waitForEvent('filechooser');
  await tap(phone, 'Choose a photo');
  await (await chooser).setFiles(PHOTO);
  await expect(words(phone, "Bill added. We're reading it now.")).toBeVisible();
  await expect(words(phone, 'Ready to finish on the web')).toBeVisible({ timeout: 45_000 });
  await expectFits(phone);
});
