import { WEBSITE_LEAD_CONSENT_VERSION } from '@books/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App.js';
import { createI18n } from '../shared/i18n/create.js';
import { loadBundle } from '../shared/i18n/load.js';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

async function open(path = '/contact') {
  const locale = path.startsWith('/hi') ? 'hi' : 'en';
  const i18n = createI18n(locale, await loadBundle(locale));
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </I18nextProvider>,
  );
  return { user: userEvent.setup(), t: i18n.getFixedT(locale, 'pages') };
}

type Opened = Awaited<ReturnType<typeof open>>;
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const send = ({ user, t }: Opened) => user.click(screen.getByRole('button', { name: t('contact.form.send') }));
async function fill({ user }: Opened) {
  await user.type(field('name'), 'Asha');
  await user.type(field('email'), 'asha@example.test');
  await user.click(field('consent'));
}

/** T-5001: the "ask for a demo" form. */
describe('demo form', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('sends what the visitor typed, then thanks them', async () => {
    fetchMock.mockResolvedValue(reply(201, { received: true }));
    const page = await open('/hi/contact');
    await fill(page);
    await send(page);

    const thanks = await screen.findByRole('heading', { name: page.t('contact.form.doneTitle') });
    expect(thanks).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toMatch(/\/public\/website-leads$/);
    expect(JSON.parse(init.body as string)).toMatchObject({
      name: 'Asha',
      email: 'asha@example.test',
      audience: 'business',
      locale: 'hi',
      consent: true,
      consentVersion: WEBSITE_LEAD_CONSENT_VERSION,
      website: '',
    });
  });

  it('passes on the code of the customer whose link was opened', async () => {
    fetchMock.mockResolvedValue(reply(201, { received: true }));
    const page = await open('/contact?ref=ABCD2345');
    await fill(page);
    await send(page);
    await screen.findByRole('heading', { name: page.t('contact.form.doneTitle') });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toMatchObject({ referralCode: 'ABCD2345' });
  });

  it('points at the first problem and sends nothing', async () => {
    const page = await open();
    await send(page);
    expect(field('name')).toHaveFocus();
    for (const id of ['name', 'email', 'consent']) expect(field(id)).toHaveAttribute('aria-invalid', 'true');
    expect(field('email')).toHaveAccessibleDescription(page.t('contact.form.error.required'));
    expect(field('phone')).toHaveAttribute('aria-invalid', 'false');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send without consent', async () => {
    const page = await open();
    await fill(page);
    await page.user.click(field('consent'));
    await send(page);
    expect(field('consent')).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['too many requests', () => Promise.resolve(reply(429, {})), 'contact.form.limited'],
    ['a server fault', () => Promise.resolve(reply(500, {})), 'contact.form.failed'],
    ['no connection', () => Promise.reject(new TypeError('offline')), 'contact.form.failed'],
  ] as const)('keeps the text and explains %s', async (_label, answer, key) => {
    fetchMock.mockImplementation(answer);
    const page = await open();
    await fill(page);
    await send(page);
    expect(await screen.findByText(page.t(key))).toBeInTheDocument();
    expect(field('name')).toHaveValue('Asha');
  });

  it('shows a problem only the server found, on its field', async () => {
    fetchMock.mockResolvedValue(reply(400, { error: { fieldIssues: { email: [{ code: 'EMAIL_INVALID' }] } } }));
    const page = await open();
    await fill(page);
    await send(page);
    expect(await screen.findByText(page.t('contact.form.error.email'))).toBeInTheDocument();
    expect(field('email')).toHaveFocus();
  });

  it.each([
    ['accountant', 'accountant'],
    ['nonsense', 'business'],
  ])('a link with ?for=%s selects %s', async (wanted, selected) => {
    await open(`/contact?for=${wanted}`);
    expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', selected);
  });
});
