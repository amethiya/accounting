import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { Api, type Json } from './api.ts';
import { giveRole, TestCompany, today, type CompanyOptions } from './company.ts';
import { PASSWORD, PHONE_URL } from './settings.mjs';
import { test as base } from './test.ts';

/**
 * The phone app in a browser window the size of a small phone. It is the same app: the same screens, wording and
 * requests. The camera, fingerprint, share sheet and messages of a real phone are the parts this can't reach.
 */
export const PHONE_SIZE = { width: 360, height: 740 };

/** False when the phone app's packages are not installed. Its tests are then skipped. */
export const phoneRuns = () => fetch(PHONE_URL).then((r) => r.ok, () => false);

export interface Person {
  email: string;
  id: string;
  /** This person on a computer, for preparing data. A phone and a computer can stay signed in together. */
  api: Api;
}

async function personOf(kind: 'accountant' | 'customer' | 'clerk' | 'partner', worker: number): Promise<Person> {
  const email = `autotest-phone-${kind}${worker}@example.com`;
  const api = new Api(email);
  const { user } = await api.signIn();
  return { email, id: user.id, api };
}

export interface FirmOptions extends CompanyOptions {
  /** Fills the company's books. This comes before the firm takes them over, since entries then need its approval. */
  books?: (company: TestCompany) => Promise<void>;
}

/** An accounting firm with one customer company. Every test file has its own, so its numbers are exact. */
export class TestFirm {
  id = '';
  name = '';
  company = new TestCompany();
  accountant!: Person;
  /** Uses the company's simple customer portal. */
  customer!: Person;
  /** Works in the company and sends documents for approval. */
  clerk!: Person;
  /** Where each person's place in this firm and company can be ended. */
  private readonly places: string[] = [];

  async create(setup: Api, worker: number, options: FirmOptions): Promise<void> {
    const [accountant, customer, clerk, partner] = await Promise.all([personOf('accountant', worker), personOf('customer', worker), personOf('clerk', worker), personOf('partner', worker)]);
    Object.assign(this, { accountant, customer, clerk });
    this.name = `Phone Firm ${Date.now().toString(36)}`;
    const partnerId = (await setup.must('GET', '/partners')).data[0].id;
    this.id = (await setup.must('POST', '/ca-firms', { name: this.name, partnerId })).id;
    await giveRole(setup, partner.id, 'ca-owner', 'ca_firm', this.id);
    this.places.push(await giveRole(setup, this.accountant.id, 'ca-owner', 'ca_firm', this.id));
    this.places.push(await this.company.create(setup, this.customer.id, { features: options.features, partnerId }, 'portal-customer'));
    this.places.push(await giveRole(setup, this.clerk.id, 'data-entry-operator', 'company', this.company.id));
    await options.books?.(this.company);
    await setup.must('POST', `/ca-firms/${this.id}/clients/link`, { companyId: this.company.id, makeManagingFirm: true });
  }

  /** So that these people start the next test file with no firm and no company, and are not asked to choose one. */
  async leave(setup: Api): Promise<void> {
    for (const place of this.places.splice(0)) await setup.must('DELETE', place);
  }

  /** The firm's own work: tasks, monthly list, papers of all customers. */
  firm = (method: string, path: string, body?: object): Promise<Json> => this.accountant.api.must(method, path, body, { 'x-scope': `ca_firm:${this.id}` });
  /** The accountant in the books of the customer. */
  books = (method: string, path: string, body?: object): Promise<Json> => this.accountant.api.must(method, path, body, { 'x-company-id': this.company.id });

  /** A journal entry from the clerk that waits for the accountant. */
  async sendForApproval(narration: string, amount = '1200'): Promise<void> {
    const [rent, cash] = await Promise.all([this.company.ledgerId('Rent'), this.company.ledgerId('Cash')]);
    const here = { 'x-company-id': this.company.id };
    const lines = [{ ledgerId: rent, debit: amount, credit: '0' }, { ledgerId: cash, debit: '0', credit: amount }];
    const voucher = await this.clerk.api.must('POST', '/accounting/vouchers', { type: 'journal', date: today(), narration, lines, post: false }, here);
    await this.clerk.api.must('POST', '/review/submissions', { documentType: 'manual_voucher', documentId: voucher.id, documentVersion: voucher.version }, here);
  }
}

/** The part of the phone's screen a person sees. Screens left open under this one are ignored. */
export const seen = (found: Locator): Locator => found.filter({ visible: true }).last();
export const button = (page: Page, name: string | RegExp): Locator => seen(page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }));
export const words = (page: Page, text: string | RegExp): Locator => seen(page.getByText(text, typeof text === 'string' ? { exact: true } : {}));
export const box = (page: Page, label: string): Locator => seen(page.getByLabel(label, { exact: true }));
/** Presses a button by the words on it, or a line of a list by the start of its words. */
export const tap = (page: Page, name: string | RegExp): Promise<void> => button(page, name).click();
/** One of the choices next to each other, such as "This month". */
export const choose = (page: Page, name: string): Promise<void> => seen(page.getByRole('radio', { name, exact: true }).or(page.getByRole('tab', { name, exact: true }))).click();
/** A button of the bar at the bottom. */
export const openTab = (page: Page, name: string): Promise<void> => page.getByRole('tablist').last().getByRole('tab', { name, exact: true }).or(page.getByRole('link', { name, exact: true })).filter({ visible: true }).last().click();

export async function signInOnPhone(page: Page, login: string, password = PASSWORD): Promise<void> {
  await page.goto(PHONE_URL);
  await box(page, 'Email or mobile number').fill(login);
  await box(page, 'Password').fill(password);
  await tap(page, 'Sign in');
}

/** Text that runs over the edge of the phone, or is cut off. */
export async function expectFits(page: Page): Promise<void> {
  const wide = await page.evaluate((width) => {
    const shown = (element: Element) => element.getClientRects().length > 0 && (element as HTMLElement).checkVisibility({ visibilityProperty: true });
    return [...document.querySelectorAll('div, input, button')]
      .filter((e) => e.children.length === 0 && e.textContent?.trim() && shown(e) && (e.getBoundingClientRect().right > width + 1 || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis')))
      .map((e) => e.textContent);
  }, PHONE_SIZE.width);
  expect(wide, 'These words do not fit on the phone').toEqual([]);
}

interface PhoneTest {
  /** An empty phone. */
  phone: Page;
  /** A phone of a second person. */
  anotherPhone: () => Promise<Page>;
}

export const test = base.extend<PhoneTest>({
  anotherPhone: async ({ browser, noProblems }, use) => {
    const opened: BrowserContext[] = [];
    await use(async () => {
      const context = await newPhone(browser);
      opened.push(context);
      const page = await context.newPage();
      page.on('pageerror', (error) => noProblems.push(`The app crashed: ${error.message}`));
      page.on('response', (response) => {
        if (response.status() >= 500) noProblems.push(`The server failed: ${response.status()} ${response.request().method()} ${response.url()}`);
      });
      return page;
    });
    for (const context of opened) await context.close();
  },
  phone: async ({ anotherPhone }, use) => use(await anotherPhone()),
});
export { expect };

const newPhone = (browser: Browser): Promise<BrowserContext> =>
  browser.newContext({ viewport: PHONE_SIZE, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-IN', timezoneId: 'Asia/Kolkata', acceptDownloads: true });

/** Makes a new accounting firm with one customer company for a test file. */
export function useFirm(options: FirmOptions = {}, prepare?: (firm: TestFirm) => Promise<void>): TestFirm {
  const firm = new TestFirm();
  test.beforeAll(async ({ setup }, info) => {
    test.skip(!(await phoneRuns()), 'The phone app is not installed (see README.md)');
    await firm.create(setup, info.parallelIndex, options);
    await prepare?.(firm);
  });
  test.afterAll(({ setup }) => firm.leave(setup));
  return firm;
}
