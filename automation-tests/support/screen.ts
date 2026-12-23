import { expect, type Download, type Locator, type Page } from '@playwright/test';

/** Any part of a screen that holds fields: the page, a window, or one section. */
type Area = Page | Locator;

/** Opens a drop-down or a search box and picks the choice that contains the text. */
export async function pick(area: Area, label: string | RegExp, choice: string | RegExp): Promise<void> {
  const field = area.getByRole('combobox', { name: label, ...(typeof label === 'string' ? { exact: true } : {}) });
  const page = 'page' in area ? (area as Locator).page() : (area as Page);
  if (typeof choice === 'string' && (await field.evaluate((element) => element.tagName === 'INPUT'))) await field.fill(choice);
  else await field.click();
  await page.getByRole('option').filter({ hasText: choice }).first().click();
}

/** Types into a box. */
export async function type(area: Area, label: string | RegExp, value: string): Promise<void> {
  await area.getByRole('textbox', { name: label, ...(typeof label === 'string' ? { exact: true } : {}) }).fill(value);
}

/** Types into several boxes: { Name: 'Asha Stores', City: 'Pune' }. */
export async function fillIn(area: Area, values: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(values)) await type(area, label, value);
}

/** Presses a button by the words on it. */
export async function press(area: Area, name: string | RegExp): Promise<void> {
  await area.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).first().click();
}

/** The main part of the screen, without the menu and the top bar. */
export const main = (page: Page): Locator => page.getByRole('main');

/** Presses a button that opens a window, and gives back the window. */
export async function openWindow(page: Page, button: string | RegExp): Promise<Locator> {
  await press(main(page), button);
  const window = page.getByRole('dialog').last();
  await expect(window).toBeVisible();
  return window;
}

/** Presses the last button of a window and waits until the window has closed, which means the app accepted it. */
export async function finish(window: Locator, button: string | RegExp = 'Save'): Promise<void> {
  await press(window, button);
  await expect(window).toBeHidden();
}

/** The question the app asks before something final, such as "Post this invoice?". Answers it and waits until it has closed. */
export async function confirm(page: Page, button: string | RegExp): Promise<void> {
  const question = page.getByRole('dialog').or(page.getByRole('alertdialog')).last();
  await question.getByRole('button', { name: button, ...(typeof button === 'string' ? { exact: true } : {}) }).last().click();
  await expect(question).toBeHidden({ timeout: 20_000 });
}

/** "Save and post", then yes to the question. Waits for the saved document. */
export async function saveAndPost(page: Page): Promise<void> {
  await press(main(page), 'Save and post');
  await confirm(page, /^Post/);
  await expect(main(page).getByText('Posted', { exact: true }).first()).toBeVisible();
}

/** "Save and issue", then yes to the question. Used by quotations and orders, which do not enter the books. */
export async function saveAndIssue(page: Page): Promise<void> {
  await press(main(page), 'Save and issue');
  await confirm(page, /^Issue/);
  await expect(main(page).getByText(/^Issued/).first()).toBeVisible();
}

/** The value beside a label, such as "Balance" and "1,180.00". */
export function valueOf(area: Area, label: string): Locator {
  const page = 'page' in area ? (area as Locator).page() : (area as Page);
  return area.locator('div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').last();
}

/** The row of a table that contains all these texts. */
export function row(area: Area, ...texts: (string | RegExp)[]): Locator {
  let rows = area.getByRole('row');
  for (const text of texts) rows = rows.filter({ hasText: text });
  return rows.first();
}

/** Runs an action that downloads a file, and gives back the file. */
export async function download(page: Page, action: () => Promise<void>): Promise<Download> {
  const file = page.waitForEvent('download', { timeout: 45_000 });
  await action();
  return file;
}

/** Fills line 1, 2, 3... of an invoice, bill or order. The rate and the GST come from the item. */
export async function addLine(page: Page, line: number, item: string, quantity: string, rate?: string): Promise<void> {
  const quantityBox = page.getByRole('textbox', { name: `Quantity, line ${line}`, exact: true });
  if (!(await quantityBox.isVisible())) await press(main(page), 'Add line');
  await pick(main(page), `Item, line ${line}`, item);
  await quantityBox.fill(quantity);
  if (rate) await type(main(page), `Rate, line ${line}`, rate);
}

/** Opens "More" at the top of a document and picks an action, such as "Create credit note" or "Cancel". */
export async function fromMore(page: Page, action: string | RegExp): Promise<void> {
  await press(main(page), 'More');
  const menu = page.getByRole('dialog').or(page.getByRole('menu')).last();
  await menu.getByRole('button', { name: action }).or(menu.getByRole('menuitem', { name: action })).first().click();
}
