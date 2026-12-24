import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { Api } from './api.ts';
import { TestCompany, type CompanyOptions } from './company.ts';
import { ADMIN_URL, PASSWORD, PORTS, WEB_URL } from './settings.mjs';

export { expect };
export type { TestCompany };

/** The e-mail of a ready-made demo person, such as demoUser('ca-owner'). */
export const demoUser = (role: string) => `demo-${role}@demo.booksERP.test`;

/** A platform admin for tests that must not end the session of the demo super admin. */
export const SPARE_ADMIN = 'autotest-setup15@example.com';
/** A person who works nowhere yet. */
export const SPARE_PERSON = 'autotest-owner15@example.com';

/** The part that reads bank statements and receipts is optional. Tests that need it are skipped without it. */
export const readerRuns = () => fetch(`http://localhost:${PORTS.parser}/health`).then(() => true, () => false);

/** Signs in through the login page, the way a person does. */
export async function signIn(page: Page, email: string, password = PASSWORD, address = WEB_URL): Promise<void> {
  await page.goto(`${address}/login`);
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Picks a company, or an accounting firm, in the list at the top left. */
export async function openCompany(page: Page, name: string): Promise<void> {
  const picker = page.getByRole('banner').getByRole('button', { name: 'Switch company or practice' });
  await expect(picker).toBeEnabled();
  if (((await picker.textContent()) ?? '').includes(name)) return;
  const search = page.getByRole('dialog').getByRole('combobox');
  const row = page.getByRole('option').filter({ hasText: name }).first();
  // Right after signing in the app opens the last company by itself, which closes the list again.
  await expect(async () => {
    if (!(await page.getByRole('option').first().isVisible())) await picker.click();
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 15_000 });
  if (await search.isVisible()) await search.fill(name);
  await row.click();
  await expect(picker).toContainText(name);
}

/** Things that must never happen while a test uses a screen. Each one fails the test, even when the test did not look for it. */
function watch(page: Page, problems: string[]): void {
  page.on('pageerror', (error) => problems.push(`The screen crashed: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) problems.push(`The server failed: ${response.status()} ${response.request().method()} ${response.url()}`);
  });
}

class SignedInPeople {
  private readonly contexts = new Map<string, BrowserContext>();
  constructor(private readonly browser: Browser) {}

  async get(email: string, address: string): Promise<BrowserContext> {
    const known = this.contexts.get(email);
    if (known) return known;
    const context = await this.browser.newContext();
    const page = await context.newPage();
    await signIn(page, email, PASSWORD, address);
    await page.close();
    this.contexts.set(email, context);
    return context;
  }
  async close(): Promise<void> {
    for (const context of this.contexts.values()) await context.close();
  }
}

interface EachTest {
  /** Who uses the browser. Left out, it is the owner of the company made by `useCompany`. */
  person: string | undefined;
  /** Which screens: the app, or the admin portal. */
  portal: 'app' | 'admin';
  noProblems: string[];
  /** A tab of a second person, for work that goes from one person to another. */
  openAs: (email: string, portal?: 'app' | 'admin') => Promise<Page>;
}
interface EachWorker {
  /** The server, as a platform admin. For preparing data. */
  setup: Api;
  people: SignedInPeople;
  owner: { email: string; id: string };
}

export const test = base.extend<EachTest, EachWorker>({
  person: [undefined, { option: true }],
  portal: ['app', { option: true }],

  setup: [
    async ({}, use, info) => {
      const api = new Api(`autotest-setup${info.parallelIndex}@example.com`);
      await api.signIn();
      await use(api);
    },
    { scope: 'worker' },
  ],
  owner: [
    async ({}, use, info) => {
      const email = `autotest-owner${info.parallelIndex}@example.com`;
      const { user } = await new Api(email).signIn();
      await use({ email, id: user.id });
    },
    { scope: 'worker' },
  ],
  people: [
    async ({ browser }, use) => {
      const people = new SignedInPeople(browser);
      await use(people);
      await people.close();
    },
    { scope: 'worker' },
  ],

  noProblems: async ({}, use) => {
    const problems: string[] = [];
    await use(problems);
    expect(problems, 'The app had an error while this test used it').toEqual([]);
  },

  openAs: async ({ people, noProblems }, use) => {
    const opened: Page[] = [];
    await use(async (email, portal = 'app') => {
      const address = portal === 'admin' ? ADMIN_URL : WEB_URL;
      const page = await (await people.get(email, address)).newPage();
      opened.push(page);
      watch(page, noProblems);
      // A short address such as page.goto('/sales/invoices') means the app this test is about.
      const goto = page.goto.bind(page);
      page.goto = (url, options) => goto(url.startsWith('/') ? address + url : url, options);
      return page;
    });
    for (const page of opened) await page.close();
  },

  // `page` is a browser tab that is already signed in.
  page: async ({ openAs, owner, person, portal }, use) => {
    await use(await openAs(person ?? owner.email, portal));
  },
});

/**
 * Makes a new, empty company for one test file and opens it. Every file has its own company, so one file can never
 * break another, and totals in the tests are exact.
 */
export function useCompany(options: CompanyOptions = {}, prepare?: (company: TestCompany) => Promise<void>): TestCompany {
  const company = new TestCompany();
  test.beforeAll(async ({ setup, owner, people }) => {
    await company.create(setup, owner.id, options);
    await prepare?.(company);
    const page = await (await people.get(owner.email, WEB_URL)).newPage();
    await page.goto(WEB_URL);
    await openCompany(page, company.name);
    await page.close();
  });
  return company;
}
