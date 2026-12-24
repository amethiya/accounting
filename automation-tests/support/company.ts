import type { Answer, Api, Json } from './api.ts';

export interface CompanyOptions {
  /** Switches from Settings > Features to turn on, such as 'loans' or 'payroll'. */
  features?: string[];
  /** The partner of the accounting firm that will keep these books. */
  partnerId?: string;
}

export interface Named {
  id: string;
  name: string;
}

/** Today in India, as 2026-04-30. */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** A date some days before or after today. */
export function dayFromToday(days: number): string {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Gives a person a role. Answers with the address where that can be ended again. */
export async function giveRole(setup: Api, userId: string, slug: string, scopeType: string, scopeId: string): Promise<string> {
  const roles: Json[] = await setup.must('GET', '/roles');
  const address = `/users/${userId}/role-assignments`;
  const { id } = await setup.must('POST', address, { roleId: roles.find((r) => r.slug === slug).id, scopeType, scopeId });
  return `${address}/${id}`;
}

/** A company made for the tests, with short ways to put data into it. */
export class TestCompany {
  id = '';
  name = '';
  private api!: Api;

  /** Answers with the place where the owner's role can be taken away again. */
  async create(api: Api, ownerId: string, options: CompanyOptions, ownerRole = 'business-owner'): Promise<string> {
    this.api = api;
    this.name = `Test Traders ${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    this.id = (await api.must('POST', '/companies', { name: this.name, stateCode: '27', partnerId: options.partnerId })).id;
    await this.put(`/companies/${this.id}/profile`, {
      name: this.name,
      legalName: `${this.name} Private Limited`,
      gstin: '27AAPFU0939F1ZV',
      addressLine1: '12 Market Road',
      city: 'Pune',
      stateCode: '27',
      pincode: '411001',
      phone: '9820012345',
      email: 'accounts@example.com',
      financialYearStartMonth: 4,
    });
    await this.put('/accounting/settings/books-start', { booksStartDate: '2025-04-01' });
    if (options.features?.length) {
      const { version } = await this.get('/settings');
      await this.put('/settings/features', { expectedVersion: version, features: options.features.map((key) => ({ key, enabled: true })) });
    }
    return giveRole(api, ownerId, ownerRole, 'company', this.id);
  }

  private readonly here = () => ({ 'x-company-id': this.id });
  get = (path: string): Promise<Json> => this.api.must('GET', path, undefined, this.here());
  post = (path: string, body: object = {}): Promise<Json> => this.api.must('POST', path, body, this.here());
  put = (path: string, body: object): Promise<Json> => this.api.must('PUT', path, body, this.here());
  /** Sends without expecting success, for tests that check a refusal. */
  try = (method: string, path: string, body?: object): Promise<Answer> => this.api.send(method, path, body, this.here());

  async customer(name: string, more: object = {}): Promise<Named> {
    return this.post('/masters/parties', { name, partyType: 'customer', stateCode: '27', ...more });
  }
  async supplier(name: string, more: object = {}): Promise<Named> {
    return this.post('/masters/parties', { name, partyType: 'supplier', stateCode: '27', ...more });
  }
  /** Goods with 18 % GST. */
  async item(name: string, more: object = {}): Promise<Named> {
    const rates = await this.get('/masters/tax-rates?pageSize=100');
    const rate = (rates.data ?? rates.items).find((r: Json) => Number(r.rate) === 18);
    return this.post('/masters/items', { name, itemType: 'goods', hsnCode: '940330', unit: 'NOS', taxRateId: rate.id, ...more });
  }
  async bank(name = 'City Bank'): Promise<Named> {
    return this.post('/masters/bank-accounts', { name, bankName: name, accountNumber: String(Date.now()), ifsc: 'HDFC0001234' });
  }
  async ledgerId(name: string): Promise<string> {
    const found = await this.get(`/masters/ledgers?pageSize=100&search=${encodeURIComponent(name)}`);
    const ledger = (found.data ?? found.items).find((l: Json) => l.name === name);
    if (!ledger) throw new Error(`No ledger called "${name}"`);
    return ledger.id;
  }
  /** A posted sales invoice with one line. */
  async invoice(customerId: string, itemId: string, quantity: string, rate: string, more: object = {}): Promise<Json> {
    const item = await this.get(`/masters/items/${itemId}`);
    const made = await this.post('/sales/invoices', { customerId, date: today(), lines: [{ itemId, quantity, rate, taxRateId: item.taxRateId }], post: true, confirmed: true, ...more });
    return made.document;
  }
  /** A posted purchase bill with one line. */
  async bill(supplierId: string, itemId: string, quantity: string, rate: string, more: object = {}): Promise<Json> {
    const item = await this.get(`/masters/items/${itemId}`);
    const made = await this.post('/purchase/bills', { supplierId, date: today(), supplierBillNumber: `SB-${Date.now()}`, lines: [{ itemId, quantity, rate, taxRateId: item.taxRateId }], post: true, confirmed: true, ...more });
    return made.document;
  }
}
