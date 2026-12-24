import { box, button, choose, expect, expectFits, openTab, seen, signInOnPhone, tap, test, useFirm, words } from '../support/phone.ts';

/** The phone app as an accounting firm sees it: approve entries, answer papers, keep tasks, read reports. */

const firm = useFirm({}, async (made) => {
  await made.sendForApproval('Rent for April', '1200');
  await made.sendForApproval('Rent for May', '1350');
  await made.firm('POST', '/practice/tasks', { title: 'File the GST return', companyId: made.company.id, priority: 'high' }).then(async (task) => {
    await made.firm('POST', `/practice/tasks/${task.id}/steps`, { title: 'Match the bank' });
  });
});

test.beforeEach(({ phone }) => signInOnPhone(phone, firm.accountant.email));

test('approves one entry and sends another back with a reason', async ({ phone, anotherPhone }) => {
  await expect(words(phone, '2 documents are waiting for your approval')).toBeVisible();
  await expectFits(phone);
  await tap(phone, 'Review now');
  await tap(phone, /Rent for April/);
  await expect(words(phone, 'What this adds to the books')).toBeVisible();
  await expect(words(phone, '₹1,200.00 Debit')).toBeVisible();
  await expect(phone.getByText('₹0.00')).toHaveCount(0);
  await expectFits(phone);
  await tap(phone, 'Approve');
  await expect(words(phone, `This posts to ${firm.company.name}'s books.`)).toBeVisible();
  await tap(phone, 'Yes, approve');
  await expect(words(phone, /^Approved as /)).toBeVisible();
  await tap(phone, 'Back');
  await expect(phone.getByRole('button', { name: /Rent for April/ }).filter({ visible: true })).toHaveCount(0);

  await tap(phone, /Rent for May/);
  await tap(phone, 'Send back');
  await tap(phone, 'Send back');
  await expect(words(phone, 'Write what needs to change.')).toBeVisible();
  await box(phone, 'What needs to change?').fill('Please add the bill');
  await tap(phone, 'Send back');
  await expect(words(phone, 'Sent back')).toBeVisible();

  // The person who sent them sees both answers.
  const clerk = await anotherPhone();
  await signInOnPhone(clerk, firm.clerk.email);
  await tap(clerk, /^Alerts/);
  await expect(button(clerk, /New/)).toBeVisible();
  await tap(clerk, 'Back');
  await openTab(clerk, 'Approvals');
  await tap(clerk, /Rent for May/);
  await expect(words(clerk, 'Please add the bill')).toBeVisible();
});

test('adds a task, ticks a step, comments and finishes it', async ({ phone }) => {
  await openTab(phone, 'Tasks');
  await tap(phone, 'Add a task');
  await seen(phone.getByRole('button', { name: 'Add a task', exact: true })).click();
  await expect(words(phone, /^Write at least/)).toBeVisible();
  await box(phone, 'What has to be done').fill('Call the bank');
  await choose(phone, 'Tomorrow');
  await seen(phone.getByRole('button', { name: 'Add a task', exact: true })).click();
  await expect(words(phone, 'Task added')).toBeVisible();
  await expect(button(phone, /Call the bank/)).toContainText('To do');

  await choose(phone, 'Everyone');
  await tap(phone, /File the GST return/);
  await tap(phone, 'Take it');
  await expect(words(phone, 'Accountant Phone')).toBeVisible();
  const step = seen(phone.getByRole('checkbox', { name: 'Match the bank' }));
  await step.click();
  await expect(step).toBeChecked();
  await box(phone, 'Write a comment').fill('Waiting for one bill');
  await tap(phone, 'Add comment');
  await expect(words(phone, 'Waiting for one bill')).toBeVisible();
  await expect(box(phone, 'Write a comment')).toHaveValue('');
  await expectFits(phone);
  await tap(phone, 'Mark done');
  await expect(button(phone, 'Reopen')).toBeVisible();
  await tap(phone, 'Back');
  await choose(phone, 'Done');
  await expect(button(phone, /File the GST return/)).toBeVisible();
});

test("reads a customer's reports without leaving the firm", async ({ phone }) => {
  await tap(phone, 'Reports for a customer');
  await box(phone, 'Search companies').fill(firm.company.name);
  await tap(phone, new RegExp(firm.company.name));
  for (const report of ['Trial balance', 'Profit and loss', 'Balance sheet']) {
    await tap(phone, new RegExp(`^${report}`, 'i'));
    await expect(button(phone, 'Share PDF')).toBeEnabled();
    await expectFits(phone);
    await tap(phone, 'Back');
  }
});

test('opens a customer and comes back to the firm', async ({ phone }) => {
  await tap(phone, 'Choose a company');
  await tap(phone, new RegExp(firm.company.name));
  await expect(words(phone, firm.company.name)).toBeVisible();
  await expect(words(phone, 'To collect')).toBeVisible();
  // The accountant receives papers, and is not asked to send any.
  await expect(phone.getByText(/^Send your bills and papers to/)).toHaveCount(0);
  await openTab(phone, 'Account');
  await tap(phone, 'Change');
  await tap(phone, new RegExp(firm.name));
  await expect(button(phone, 'Reports for a customer')).toBeVisible();
});
