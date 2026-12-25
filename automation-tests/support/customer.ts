import type { Page } from '@playwright/test';

import { Api, type Answer, type Json } from './api.ts';
import { TestCompany, today } from './company.ts';
import { API_URL, PASSWORD } from './settings.mjs';
import { openCompany, test } from './test.ts';

/** A small but real picture, so that the app accepts it as a photo. */
export const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** A small PDF. The text inside makes each one different: the app leaves out a file that was sent before. */
export const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
export const paper = (name: string, text = name) => ({ name, mimeType: 'application/pdf', buffer: pdf(text) });

/** This month as 2026-04, or a month before it. */
export function month(back = 0): string {
  const [year, number] = today().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 - back, 1)).toISOString().slice(0, 7);
}

/** A mobile number nobody has used in this run. */
export const newMobile = () => `9${String(Date.now()).slice(-7)}${String(Math.floor(Math.random() * 100)).padStart(2, '0')}`;

/**
 * A company looked after by an accounting firm, with a customer who signs in with a mobile number. The firm, the company
 * and the login are new for each test file.
 */
export class FirmCustomer extends TestCompany {
  firmId = '';
  firmName = '';
  /** The customer's login: a mobile number. The password is the usual one of the tests. */
  mobile = '';
  /** Someone of the accounting firm, for a second browser tab. */
  accountant = '';
  loginId = '';
  private firm!: Api;
  private direct?: Api;

  async start(setup: Api, ownerId: string, worker: number): Promise<void> {
    // People nobody else uses, one set for each browser at work: a person can be signed in at one place only.
    const server = `autotest-owner${4 + worker}@example.com`;
    this.accountant = `autotest-owner${9 + worker}@example.com`;
    this.firm = new Api(server);
    const { user } = await this.firm.signIn();
    // Looked up, not signed in: that would end the session of the browser tab.
    const second = (await setup.must('GET', `/admin/users?search=${encodeURIComponent(this.accountant)}`)).data[0] as Json;
    this.firmName = `Test Accountants ${Date.now().toString(36)}`;
    const partner = (await setup.must('GET', '/partners?pageSize=100')).data.find((p: Json) => p.name === 'Demo Partner 2');
    await this.create(setup, ownerId, { partnerId: partner.id });
    this.firmId = (await setup.must('POST', '/ca-firms', { name: this.firmName, partnerId: partner.id })).id;
    const answer = await setup.must('GET', '/roles?pageSize=100');
    const roles: Json[] = answer.data ?? answer.items ?? answer;
    const role = roles.find((r) => r.slug === 'ca-owner');
    for (const id of [user.id, second.id]) await setup.must('POST', `/users/${id}/role-assignments`, { roleId: role.id, scopeType: 'ca_firm', scopeId: this.firmId });
    await setup.must('POST', `/ca-firms/${this.firmId}/clients/link`, { companyId: this.id, makeManagingFirm: true });
    this.mobile = newMobile();
    await this.newLogin(this.mobile, 'Ramesh Customer');
  }

  /** Gives a login and chooses the first own password, as the customer does at the first sign-in. */
  async newLogin(mobile: string, fullName: string): Promise<void> {
    const made = await this.asFirm('POST', `/practice/portal/customers/${this.id}/logins`, { fullName, loginId: mobile, access: 'simple' });
    this.loginId = made.login.id;
    const answer = await signInAnswer({ email: mobile, password: made.password, newPassword: PASSWORD });
    if (answer.status !== 200) throw new Error(`The new login could not sign in: ${JSON.stringify(answer.body)}`);
  }

  /** A tab of the accountant, at the desk of this customer's firm. */
  async accountantTab(openAs: (email: string) => Promise<Page>): Promise<Page> {
    const page = await openAs(this.accountant);
    await page.goto('/');
    await openCompany(page, this.firmName);
    return page;
  }

  /** The customer talking to the server directly, to check that it refuses what the screen does not offer. */
  async asCustomer(method: string, path: string, body?: object): Promise<Answer> {
    // A login of its own: signing in ends the session the browser holds.
    if (!this.direct) {
      const mobile = newMobile();
      await this.newLogin(mobile, 'Direct Customer');
      this.direct = new Api(mobile);
      await this.direct.signIn();
    }
    return this.direct.send(method, path, body, { 'x-company-id': this.id });
  }

  /** The accounting firm at its own desk. */
  asFirm = (method: string, path: string, body?: object): Promise<Json> => this.firm.must(method, path, body, { 'x-scope': `ca_firm:${this.firmId}` });
  /** A posted sales invoice. The books of a firm's customer are reviewed, so the accountant enters it. */
  posted(customerId: string, itemId: string, quantity: string, rate: string, taxRateId: string): Promise<Json> {
    return this.inBooks('POST', '/sales/invoices', { customerId, date: today(), lines: [{ itemId, quantity, rate, taxRateId }], post: true, confirmed: true });
  }

  /** The accounting firm inside this customer's books. */
  inBooks = (method: string, path: string, body?: object): Promise<Json> => this.firm.must(method, path, body, { 'x-company-id': this.id });
}

/** Signs in without a screen and gives back the answer, a refusal too. */
export async function signInAnswer(body: { email: string; password: string; newPassword?: string }): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

/** Makes the firm, the company and the customer's login before the tests of one file. */
export function useCustomer(prepare?: (customer: FirmCustomer) => Promise<void>): FirmCustomer {
  const customer = new FirmCustomer();
  test.beforeAll(async ({ setup, owner }, info) => {
    await customer.start(setup, owner.id, info.parallelIndex);
    await prepare?.(customer);
  });
  return customer;
}
