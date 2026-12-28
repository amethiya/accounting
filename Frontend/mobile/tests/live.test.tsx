/**
 * The real screens against a real, seeded API. Skipped unless BOOKS_API_URL is set (see README.md):
 *   BOOKS_API_URL=http://localhost:3200/api/v1 pnpm test live
 * It approves and returns demo documents, so run it on a freshly seeded database.
 */

import { convertFormDataAsync } from 'expo/src/winter/fetch/convertFormData';
import type * as PhoneFormDataPatch from 'expo/src/winter/FormData';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import http from 'node:http';
import PhoneFormData from 'react-native/Libraries/Network/FormData';

import { useSession } from '../src/shared/session/store';

/** A 1x1 JPEG standing in for a photo of a bill. The time at its end makes it new to the server, which keeps one copy of the same photo. */
const mockPhoto = Buffer.concat([
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  ),
  Buffer.from(String(Date.now())),
]);
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
  getPendingResultAsync: () => Promise.resolve(null),
  launchImageLibraryAsync: () => Promise.resolve({ canceled: false, assets: [{ uri: 'file:///bill-photo.jpg', width: 1, height: 1 }] }),
}));
jest.mock('expo-intent-launcher', () => ({ startActivityAsync: () => Promise.resolve({}) }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache', document: 'file:///document' },
  Directory: class {
    exists = false;
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    create() {}
    delete() {}
    toString() {
      return this.uri;
    }
  },
  File: class {
    exists = false;
    uri: string;
    name: string;
    type = 'image/jpeg';
    size = 700;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
      this.name = this.uri.split('/').at(-1) ?? '';
    }
    create() {}
    copySync() {}
    writeSync() {}
    write(bytes: Uint8Array) {
      // Sharing.shareAsync below only gets the address, so check the file's contents here.
      if (this.uri.endsWith('.pdf') && Buffer.from(bytes).subarray(0, 5).toString() !== '%PDF-') throw new Error('not a PDF');
      return Promise.resolve();
    }
    bytes() {
      return Promise.resolve(new Uint8Array(mockPhoto));
    }
  },
}));
const mockShare = jest.fn(() => Promise.resolve());
jest.mock('expo-sharing', () => ({ isAvailableAsync: () => Promise.resolve(true), shareAsync: (...args: unknown[]) => mockShare(...(args as [])) }));

const API = process.env.BOOKS_API_URL;
if (API) process.env.EXPO_PUBLIC_API_URL = API;

/** The test phone has no network of its own, so requests go out through Node. */
async function nodeFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string | FormData } = {}) {
  let body: string | Uint8Array | undefined;
  const headers = { ...init.headers };
  if (init.body instanceof FormData) {
    // The same step the phone's own fetch takes with an upload.
    const form = await convertFormDataAsync(init.body);
    body = form.body;
    headers['Content-Type'] = `multipart/form-data; boundary=${form.boundary}`;
  } else body = init.body;
  return new Promise((resolve, reject) => {
    const request = http.request(url, { method: init.method ?? 'GET', headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        const reply = Buffer.concat(chunks);
        const status = response.statusCode ?? 0;
        resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(reply.toString('utf8')), arrayBuffer: () => Promise.resolve(reply) });
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}

const live = API ? describe : describe.skip;

jest.setTimeout(60_000);
const WAIT = { timeout: 8_000 };

/** The router's test kit fakes the clock, but a real server answers in real time. */
async function open() {
  const rendered = renderRouter('./src/app');
  jest.useRealTimers();
  await rendered;
  jest.useRealTimers();
}

async function typeLogin(login: string, password: string) {
  await open();
  await fireEvent.changeText(await screen.findByLabelText('Email or mobile number', {}, WAIT), login);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
}
const demoEmail = (slug: string) => `demo-${slug}@demo.booksERP.test`;
async function signIn(slug: string, pick?: string) {
  await typeLogin(demoEmail(slug), 'Demo@12345');
  if (pick) await fireEvent.press(await screen.findByRole('button', { name: new RegExp(pick) }, WAIT));
  await screen.findByText(/^Hello, /, {}, WAIT);
}
const openTab = async (name: string) => fireEvent.press((await screen.findAllByText(name, {}, WAIT)).at(-1)!);

live('phone app', () => {
  beforeAll(() => {
    globalThis.fetch = nodeFetch as unknown as typeof fetch;
    // Uploads need the phone's FormData. Node's own turns the photo into text, and the test kit stubs Expo's part of it.
    const { installFormDataPatch } = jest.requireActual<typeof PhoneFormDataPatch>('expo/src/winter/FormData');
    installFormDataPatch(PhoneFormData as unknown as typeof FormData);
    globalThis.FormData = PhoneFormData as unknown as typeof FormData;
  });
  afterEach(() => act(() => useSession.getState().end(null)));

  it('refuses a wrong password in plain words', async () => {
    await open();
    await fireEvent.changeText(await screen.findByLabelText('Email or mobile number', {}, WAIT), 'demo-business-owner@demo.booksERP.test');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'nope-nope-nope');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Incorrect email or password.', {}, WAIT)).toBeTruthy();
  });

  it('shows an owner their figures, bills and a bill in full', async () => {
    await signIn('business-owner');
    expect(await screen.findByText('To collect', {}, WAIT)).toBeTruthy();
    await openTab('Bills');
    const rows = await screen.findAllByRole('button', { name: /Mehta Steel Suppliers/ }, WAIT);
    await fireEvent.press(rows[0]!);
    expect(await screen.findByText('Items', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Supplier')).toBeTruthy();
  });

  it('lets a firm approve one document and send another back', async () => {
    await signIn('ca-owner');
    await fireEvent.press(await screen.findByRole('button', { name: 'Review now' }, WAIT));
    const purchase = (await screen.findAllByRole('button', { name: /Purchase bills|Sales invoices/ }, WAIT))[0]!;
    await fireEvent.press(purchase);
    const approve = await screen.findByRole('button', { name: 'Approve' }, WAIT);
    await waitFor(() => expect(approve).toBeEnabled(), WAIT);
    await fireEvent.press(approve);
    expect(await screen.findByText(/^This posts to Demo Company/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, approve' }));
    expect(await screen.findByText(/^Approved( as .+)?$/, {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));

    await fireEvent.press((await screen.findAllByRole('button', { name: /Manual vouchers/ }, WAIT))[0]!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Send back' }, WAIT));
    // The question's own button; the one under the page opened it.
    const confirm = () => screen.getAllByRole('button', { name: 'Send back' })[0]!;
    await fireEvent.press(confirm());
    expect(await screen.findByText('Write what needs to change.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('What needs to change?'), 'Please attach the bill.');
    await fireEvent.press(confirm());
    expect(await screen.findByText('Sent back', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Please attach the bill.', {}, WAIT)).toBeTruthy();
  });

  it('uploads a photo of a bill', async () => {
    await signIn('business-owner');
    await fireEvent.press(await screen.findByRole('button', { name: 'Scan a bill for an expense' }, WAIT));
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose a photo' }, WAIT));
    expect(await screen.findByText("Bill added. We're reading it now.", {}, WAIT)).toBeTruthy();
    expect((await screen.findAllByText(/bill-photo\.jpg/, {}, WAIT)).length).toBeGreaterThan(0);
  });

  it('shares an invoice as a PDF', async () => {
    await signIn('business-owner');
    await openTab('Bills');
    await fireEvent.press(await screen.findByRole('tab', { name: 'Invoices to collect' }, WAIT));
    await fireEvent.press((await screen.findAllByRole('button', { name: /INV\/26-27\/\d+/ }, WAIT))[0]!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Share PDF' }, WAIT));
    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1), { timeout: 30_000 });
    expect(mockShare).toHaveBeenCalledWith(expect.stringMatching(/INV-26-27-\d+\.pdf$/), expect.objectContaining({ mimeType: 'application/pdf' }));
  });

  it('sends a draft for approval', async () => {
    await signIn('sales-user');
    await openTab('Bills');
    await fireEvent.press((await screen.findAllByRole('button', { name: /Draft, no number yet/ }, WAIT))[0]!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Send for approval' }, WAIT));
    await fireEvent.press((await screen.findAllByRole('button', { name: 'Send for approval' }))[0]!);
    expect(await screen.findByText('Sent for approval', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Pending review', {}, WAIT)).toBeTruthy();
  });

  it('makes an invoice, and says how buyers could scan to pay it', async () => {
    await signIn('business-owner');
    await fireEvent.press(await screen.findByRole('button', { name: 'Make an invoice' }, WAIT));
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose a customer' }, WAIT));
    await fireEvent.press((await screen.findAllByRole('button', { name: /^Sharma Traders/ }, WAIT))[0]!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add an item' }, WAIT));
    await fireEvent.press((await screen.findAllByRole('button', { name: /^Demo Widget/ }, WAIT))[0]!);
    await fireEvent.changeText(await screen.findByLabelText(/^Quantity/, {}, WAIT), '1');
    await fireEvent.changeText(screen.getByLabelText(/^Rate/), '500');
    // This item has no GST rate of its own.
    await fireEvent.press(await screen.findByRole('radio', { name: /18/ }, WAIT));
    await fireEvent.press(screen.getByRole('button', { name: 'Check the invoice' }));
    expect(await screen.findByText('Is this right?', {}, WAIT)).toBeTruthy();
    const finish = await screen.findByRole('button', { name: /^(Confirm|Send for approval)$/ }, WAIT);
    await fireEvent.press(finish);
    await fireEvent.press((await screen.findAllByRole('button', { name: /^(Confirm|Send for approval)$/ }, WAIT))[0]!);
    expect(await screen.findByText(/^Add your UPI ID in the website settings/, {}, WAIT)).toBeTruthy();
  });

  it('shows a platform admin what needs attention, and a firm in full', async () => {
    await signIn('platform-admin');
    expect(await screen.findByText('Needs your attention', {}, WAIT)).toBeTruthy();
    await openTab('Firms');
    await fireEvent.press((await screen.findAllByRole('button', { name: /^Demo CA Firm/ }, WAIT))[0]!);
    expect(await screen.findByRole('button', { name: 'Stop this firm' }, WAIT)).toBeTruthy();
  });

  it('adds a tax notice with its photo', async () => {
    await signIn('business-owner');
    await fireEvent.press(await screen.findByRole('button', { name: 'Tax notices' }, WAIT));
    await fireEvent.press(await screen.findByRole('button', { name: 'Add a notice' }, WAIT));
    await fireEvent.press(await screen.findByRole('radio', { name: 'GST' }, WAIT));
    await fireEvent.changeText(screen.getByLabelText('What is it about?'), 'Late return of October');
    await fireEvent.changeText(screen.getByLabelText('Reply by'), '31-12-2030');
    await fireEvent.press(screen.getByRole('button', { name: 'Choose photos' }));
    await screen.findByRole('button', { name: /^Take out Photo/ }, WAIT);
    await fireEvent.press(screen.getByRole('button', { name: 'Save the notice' }));
    expect(await screen.findByRole('button', { name: 'Record the reply' }, WAIT)).toBeTruthy();
    expect(await screen.findByRole('button', { name: /^Photo .*\.jpg/ }, WAIT)).toBeTruthy();
  });

  it('lets a person switch company, language and sign out', async () => {
    await signIn('two-companies', 'Demo Company A');
    await openTab('Account');
    await fireEvent.press(await screen.findByRole('tab', { name: 'हिन्दी' }, WAIT));
    expect(await screen.findByText('भाषा')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'English' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Change' }));
    await fireEvent.press(await screen.findByRole('button', { name: /Demo Company B/ }, WAIT));
    expect(await screen.findByText('Demo Company B', {}, WAIT)).toBeTruthy();
    // An auditor there: they may look, but not add bills.
    await waitFor(() => expect(screen.queryAllByText('Scan a bill for an expense')).toHaveLength(0), WAIT);
    await openTab('Account');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await fireEvent.press((await screen.findAllByRole('button', { name: 'Sign out' }))[1]!);
    expect(await screen.findByLabelText('Password', {}, WAIT)).toBeTruthy();
  });

  describe('an accountant and a customer', () => {
    const mobile = '9876501234';
    const password = 'my-own-password-1';
    let starting = '';

    /** On the website: the accountant gives the customer a login and sends the year's figures. */
    beforeAll(async () => {
      const call = async <T,>(path: string, headers: Record<string, string>, body?: object): Promise<T> => {
        const reply = await fetch(`${API}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
        if (!reply.ok) throw new Error(`${path}: ${await reply.text()}`);
        return JSON.parse(await reply.text()) as T;
      };
      const { accessToken } = await call<{ accessToken: string }>('/auth/login', {}, { email: demoEmail('ca-owner'), password: 'Demo@12345' });
      const auth = { Authorization: `Bearer ${accessToken}` };
      const scopes = await call<{ data: { scopeType: string; scopeId: string }[] }>('/me/scopes', auth);
      const firm = { ...auth, 'X-Scope': `ca_firm:${scopes.data.find((s) => s.scopeType === 'ca_firm')?.scopeId}` };
      const companies = await call<{ data: { id: string; name: string }[] }>('/companies', auth);
      const company = companies.data.find((c) => c.name === 'Demo Company A')!;
      starting = (await call<{ password: string }>(`/practice/portal/customers/${company.id}/logins`, firm, { fullName: 'Asha Patel', loginId: mobile })).password;
      const books = { ...auth, 'X-Company-Id': company.id };
      const { years } = await call<{ years: { period: string }[] }>('/sign-offs/choices', books);
      await call('/sign-offs', books, { kind: 'year_accounts', period: years[0]!.period });
    });

    it('lets a new customer choose a password and approve the figures', async () => {
      await typeLogin(mobile, starting);
      await fireEvent.changeText(await screen.findByLabelText('Choose your own password', {}, WAIT), password);
      await fireEvent.changeText(screen.getByLabelText('Type the new password again'), password);
      await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
      await screen.findByText(/^Hello, Asha/, {}, WAIT);
      await fireEvent.press(await screen.findByRole('button', { name: 'Read and approve' }, WAIT));
      await fireEvent.press(await screen.findByRole('button', { name: /^Accounts of/ }, WAIT));
      expect(await screen.findByText('What you earned', {}, WAIT)).toBeTruthy();
      const approve = screen.getByRole('button', { name: 'Approve these figures' });
      expect(approve).toBeDisabled();
      await fireEvent.press(screen.getByRole('checkbox'));
      await fireEvent.press(approve);
      expect(await screen.findByText('Approved. Your accountant is told.', {}, WAIT)).toBeTruthy();
    });

    it('lets a customer send a paper and read a report', async () => {
      await typeLogin(mobile, password);
      await openTab('Papers');
      await fireEvent.press(await screen.findByRole('button', { name: 'Send papers' }, WAIT));
      await fireEvent.press(await screen.findByRole('radio', { name: 'Purchase bills' }, WAIT));
      await fireEvent.press(screen.getByRole('button', { name: 'Choose photos' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Send 1 file' }, WAIT));
      expect(await screen.findByText('1 file sent', {}, WAIT)).toBeTruthy();
      await fireEvent.press(screen.getAllByRole('button', { name: 'Back' }).at(-1)!);
      expect(await screen.findByRole('button', { name: /^Purchase bills, .*Photo .* 1\.jpg/s }, WAIT)).toBeTruthy();
      await openTab('Reports');
      await fireEvent.press(await screen.findByRole('button', { name: /^Profit and loss/ }, WAIT));
      expect(await screen.findByRole('button', { name: 'Share PDF' }, WAIT)).toBeTruthy();
      expect(await screen.findByText('Gross profit b/f', {}, WAIT)).toBeTruthy();
    });

    it('lets the accountant work through the papers', async () => {
      await signIn('ca-owner');
      await fireEvent.press(await screen.findByRole('button', { name: 'Open papers' }, WAIT));
      await fireEvent.press((await screen.findAllByRole('button', { name: /^Demo Company A\s*Purchase bills/ }, WAIT))[0]!);
      await fireEvent.press(await screen.findByRole('button', { name: 'Ask to send again' }, WAIT));
      await fireEvent.press(await screen.findByRole('radio', { name: /not clear/ }));
      await fireEvent.press(screen.getByRole('button', { name: 'Ask again' }));
      expect(await screen.findByText('Your customer is asked to send it again', {}, WAIT)).toBeTruthy();
    });

    it("reads a customer's report and shares it", async () => {
      mockShare.mockClear();
      await signIn('ca-owner');
      await fireEvent.press(await screen.findByRole('button', { name: 'Reports for a customer' }, WAIT));
      await fireEvent.press((await screen.findAllByRole('button', { name: /^Demo Company A/ }, WAIT)).at(-1)!);
      await fireEvent.press(await screen.findByRole('button', { name: /^Receivables/ }, WAIT));
      await fireEvent.press(await screen.findByRole('button', { name: /^Sharma Traders/ }, WAIT));
      expect(screen.getAllByText('GSTIN').length).toBeGreaterThan(0);
      await fireEvent.press(screen.getByRole('button', { name: 'Share PDF' }));
      await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1), { timeout: 30_000 });
    });

    it('adds a task and finishes it', async () => {
      await signIn('ca-owner');
      await openTab('Tasks');
      await fireEvent.press(await screen.findByRole('button', { name: 'Add a task' }, WAIT));
      await fireEvent.changeText(await screen.findByLabelText('What has to be done'), 'Call Asha about the bank');
      await fireEvent.press(screen.getAllByRole('button', { name: 'Add a task' }).at(-1)!);
      expect(await screen.findByText('Task added', {}, WAIT)).toBeTruthy();
      await fireEvent.press(await screen.findByRole('button', { name: /^Call Asha about the bank/ }, WAIT));
      await fireEvent.press(await screen.findByRole('button', { name: 'Mark done' }, WAIT));
      expect(await screen.findByRole('button', { name: 'Reopen' }, WAIT)).toBeTruthy();
    });

    it('opens what an alert is about', async () => {
      await signIn('ca-manager');
      await fireEvent.press(await screen.findByRole('button', { name: /^Alerts, \d+ new/ }, WAIT));
      await fireEvent.press((await screen.findAllByRole('button', { name: /^Approved by your customer: Accounts of the year/ }, WAIT))[0]!);
      expect(await screen.findByText(/^Approved by Asha Patel on/, {}, WAIT)).toBeTruthy();
    });
  });
});
