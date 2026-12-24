import { Api, type Json } from './api.ts';
import { TestCompany } from './company.ts';
import { WEB_URL } from './settings.mjs';
import { expect, openCompany, test } from './test.ts';

/** An accounting firm made for one test file, with its owner, one member of staff and its clients. */
export class TestFirm {
  id = '';
  name = '';
  /** Someone who works in the firm but is not its owner. */
  staff = { email: '', id: '' };
  /** A client's own boss, who approves figures and answers questions. */
  clientOwner = { email: '', id: '' };
  readonly clients: TestCompany[] = [];
  private readonly engagements = new Map<string, string>();
  private setup!: Api;
  private partnerId = '';

  async create(setup: Api, ownerId: string, worker: number): Promise<void> {
    this.setup = setup;
    this.name = `Test Accountants ${Date.now().toString(36)}${worker}`;
    const partners = await setup.must('GET', '/partners?pageSize=100');
    const partner = (partners.data ?? partners.items ?? partners).find((p: Json) => p.name === 'Demo Partner');
    this.partnerId = partner.id;
    this.id = (await setup.must('POST', '/ca-firms', { name: this.name, partnerId: partner.id })).id;
    await this.join(ownerId, 'ca-owner', 'ca_firm', this.id);
    // People no other test signs in as, so nobody loses a session or finds a company left by another test.
    const person = async (n: number) => {
      const email = `autotest-owner${n + worker}@example.com`;
      return { email, id: (await new Api(email).signIn()).user.id as string };
    };
    this.staff = await person(16);
    this.clientOwner = await person(20);
    await this.join(this.staff.id, 'ca-staff', 'ca_firm', this.id);
  }

  private async join(userId: string, slug: string, scopeType: string, scopeId: string): Promise<void> {
    const roles = await this.setup.must('GET', '/roles?pageSize=100');
    const role = (roles.data ?? roles.items ?? roles).find((r: Json) => r.slug === slug);
    if (!role) throw new Error(`No role called "${slug}"`);
    await this.setup.must('POST', `/users/${userId}/role-assignments`, { roleId: role.id, scopeType, scopeId });
  }

  /**
   * A client of the firm, with its own books. The firm's owner and the client's boss can open them. Entries of a client
   * wait for the firm's review, so what must already be in the books is entered in `before`.
   */
  async client(features: string[] = [], before?: (company: TestCompany) => Promise<unknown>): Promise<TestCompany> {
    const company = new TestCompany();
    await company.create(this.setup, this.clientOwner.id, { features, partnerId: this.partnerId });
    await before?.(company);
    const link = await this.setup.must('POST', `/ca-firms/${this.id}/clients/link`, { companyId: company.id });
    this.engagements.set(company.id, link.id);
    this.clients.push(company);
    return company;
  }

  /** Gives the member of staff a client to work on. */
  assign = (company: TestCompany): Promise<Json> =>
    this.setup.must('PUT', `/ca-firms/${this.id}/clients/${this.engagements.get(company.id)}/staff`, { userIds: [this.staff.id] });
}

/** Makes a firm for one test file and signs its owner in. Prepare its clients in `prepare`. */
export function useFirm(prepare: (firm: TestFirm) => Promise<void>): TestFirm {
  const firm = new TestFirm();
  test.beforeAll(async ({ setup, owner, people }, info) => {
    await firm.create(setup, owner.id, info.parallelIndex);
    await prepare(firm);
    const page = await (await people.get(owner.email, WEB_URL)).newPage();
    await page.goto(WEB_URL);
    await openCompany(page, firm.name);
    await expect(page.getByRole('banner')).toContainText(firm.name);
    await page.close();
  });
  return firm;
}
