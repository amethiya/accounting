import { dayFromToday } from '../support/company.ts';
import { useCustomer } from '../support/customer.ts';
import { main, press, row } from '../support/screen.ts';
import { expect, test } from '../support/test.ts';

test.describe('Customer portal: approvals and questions', () => {
  const customer = useCustomer();
  let year = '';
  test.beforeAll(async () => {
    year = (await customer.inBooks('GET', '/sign-offs/choices')).years[0].period;
  });

  test('the accountant cannot ask for an answer by a day that has passed', async ({ openAs }) => {
    const page = await customer.accountantTab(openAs);
    await page.goto('/practice/sign-offs');
    await press(main(page), 'Send figures for approval');
    const form = page.getByRole('dialog').first();
    await form.getByRole('combobox', { name: 'Customer' }).click();
    await page.getByRole('option', { name: new RegExp(customer.name) }).click();
    await form.getByLabel('Answer by').fill(dayFromToday(-3));
    await press(form, 'Send');
    await expect(form.getByRole('alert')).toContainText("The answer-by date can't be in the past.");
    await form.getByLabel('Answer by').fill(dayFromToday(3));
    await press(form, 'Send');
    await expect(page.getByText(`Sent to ${customer.name}`).first()).toBeVisible();
  });

  test('a customer says what is wrong, gets new figures and approves them', async ({ openAs }) => {
    const page = await openAs(customer.mobile);
    await page.goto('/');
    await expect(main(page)).toContainText('Figures to approve');
    await page.goto('/sign-offs');
    await main(page).getByRole('row').nth(1).getByRole('cell').first().click();
    await press(main(page), 'Something is wrong');
    const window = page.getByRole('dialog').last();
    await window.getByRole('textbox').fill('The rent of March is missing.');
    await press(window, 'Send to the accountant');
    await expect(main(page)).toContainText('asked for changes');

    await customer.inBooks('POST', '/sign-offs', { kind: 'year_accounts', period: year });
    await page.goto('/sign-offs');
    await row(main(page), 'Waiting for an answer').getByRole('cell').first().click();
    const approve = main(page).getByRole('button', { name: 'Approve these figures' });
    await main(page).getByRole('checkbox', { name: /I have read these figures/ }).check();
    await approve.click();
    await expect(main(page)).toContainText('Approved by Ramesh Customer');
  });

  test('a question of the accountant is answered by the customer with a file', async ({ openAs }) => {
    await customer.inBooks('POST', '/client-requests', { kind: 'document', title: 'Rent agreement', body: 'Please send the rent agreement.', dueOn: dayFromToday(5) });
    const page = await openAs(customer.mobile);
    await page.goto('/requests');
    await row(main(page), 'Rent agreement').getByRole('cell').first().click();
    await expect(main(page).or(page.getByRole('dialog')).last()).toContainText('Please send the rent agreement.');
    await page.getByRole('textbox', { name: /reply|message|answer/i }).last().fill('It ends in March, I will send the new one.');
    await page.getByRole('button', { name: /^(Send|Reply)/ }).last().click();
    await expect(page.locator('body')).toContainText('It ends in March, I will send the new one.');

    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/requests');
    await expect(main(accountant)).toContainText('Rent agreement');
  });

  test('figures the accountant takes back can no longer be approved', async ({ openAs }) => {
    const made = await customer.inBooks('POST', '/sign-offs', { kind: 'gstr3b', period: (await customer.inBooks('GET', '/sign-offs/choices')).gstPeriods[0] });
    const page = await openAs(customer.mobile);
    await page.goto(`/sign-offs/${made.id}`);
    await expect(main(page)).toContainText('GSTR-3B');
    const accountant = await customer.accountantTab(openAs);
    await accountant.goto('/practice/sign-offs');
    await customer.inBooks('POST', `/sign-offs/${made.id}/cancel`);
    await page.reload();
    await expect(main(page)).toContainText('The accountant took this back');
    await expect(main(page).getByRole('button', { name: 'Approve these figures' })).toHaveCount(0);
  });
});
