import { dayFromToday, today, type TestCompany } from '../support/company.ts';
import { fillIn, finish, main, openWindow, pick, press, row, type } from '../support/screen.ts';
import { expect, test, useCompany } from '../support/test.ts';

test.describe('Shop counter, factory and money abroad', () => {
  let c: TestCompany;
  useCompany({ features: ['pos', 'manufacturing', 'multi_currency'] }, async (made) => {
    c = made;
    await c.bank();
  });

  /** What the books say an account holds today, such as "500.00 credit". */
  const balance = async (name: string): Promise<number> => {
    const all = await c.get(`/accounting/ledger-balances?asOf=${today()}&pageSize=200`);
    return Number(all.data.find((l: { ledgerName?: string; name?: string }) => (l.ledgerName ?? l.name) === name)?.balance.amount ?? 0);
  };

  test('shop cash taken to the bank leaves the drawer and reaches the bank', async ({ page }) => {
    const shift = await c.post('/pos/shifts', { openingCash: '500.00' });
    await page.goto(`/pos/shifts/${shift.id}`);
    const form = await openWindow(page, 'Move cash');
    await type(form, 'Amount', '300');
    await pick(form, 'Other account', 'City Bank');
    await finish(form, /^(Move cash|Save)/);
    await expect(row(main(page), 'City Bank')).toContainText('₹300.00');
    await expect(main(page)).toContainText('₹200.00');
    expect(await balance('City Bank')).toBe(300);
  });

  test('goods spoiled in the factory: their cost falls on the good ones', async ({ page }) => {
    const wood = await c.item('Wood', { openingStock: '100', openingStockRate: '10' });
    const chair = await c.item('Chair');
    const recipe = await c.post('/manufacturing/recipes', { itemId: chair.id, makes: '1', lines: [{ itemId: wood.id, quantity: '2' }] });
    const order = await c.post('/manufacturing/orders', { recipeId: recipe.id, quantity: '10' });
    await page.goto(`/manufacturing/orders/${order.id}`);
    const form = await openWindow(page, 'Finish goods');
    await fillIn(form, { 'Good units made': '8', 'Failed units': '2' });
    await finish(form, /^(Finish goods|Save)/);
    // 20 wood at 10 is 200. Eight good chairs carry it: 25 each.
    await expect(main(page)).toContainText('₹25.00');
    await expect(main(page)).toContainText('2 failed');
    const stock = await c.get(`/inventory/stock?asOf=${today()}&pageSize=100`);
    const chairs = stock.items.find((i: { itemName?: string; name?: string }) => (i.itemName ?? i.name) === 'Chair');
    expect([Number(chairs.quantity), Number(chairs.value)]).toEqual([8, 200]);
  });

  test('unpaid dollars are valued at the month-end rate, and the entry can be undone', async ({ page }) => {
    const buyer = await c.customer('Boston Imports', { stateCode: '96' });
    const pen = await c.item('Pen', { openingStock: '100', openingStockRate: '10' });
    await c.post('/multicurrency/luts', { number: 'AD270326000001X', validFrom: '2025-04-01', validTo: dayFromToday(90) });
    await c.post('/multicurrency/documents', { kind: 'invoice', partyId: buyer.id, date: dayFromToday(-1), currency: 'USD', rate: '85', treatment: 'lut', country: 'US', lines: [{ itemId: pen.id, quantity: '10', rate: '20' }] });
    await c.put('/multicurrency/rates', { currency: 'USD', onDate: today(), rate: '87' });
    await page.goto('/multicurrency/outstanding');
    // 200 dollars booked at 85 and worth 87: 400 rupees more.
    await expect(row(main(page), 'Boston Imports')).toContainText('₹400.00');
    await press(main(page), /^Write the value on/);
    await finish(page.getByRole('dialog').or(page.getByRole('alertdialog')).last(), /^(Write the value|Confirm|Yes)/);
    await expect(main(page).getByRole('button', { name: 'Undo' }).first()).toBeVisible();
    expect(await balance('Boston Imports')).toBeGreaterThan(0);
  });
});
