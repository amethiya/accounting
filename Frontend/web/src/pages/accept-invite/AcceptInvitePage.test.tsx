import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AcceptInvitePage } from './AcceptInvitePage.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { jsonResponse, resetSessionForTest, testAuthSuccess } from '../../shared/testing/sessionTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const FIRM = '22222222-2222-4222-8222-222222222222';

/** M44: joining a partner firm must point to the admin portal, not drop the person into the books app. */
describe('accepting an invitation to a partner', () => {
  beforeAll(async () => {
    await initI18n({ brand: TEST_BRAND });
    await i18n.changeLanguage('en');
    await i18n.loadNamespaces(['auth']);
  });
  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'anonymous' });
    window.location.hash = '#token=secret';
  });
  afterEach(() => vi.unstubAllGlobals());

  async function accept(defaultScope: { scopeType: 'partner' | 'ca_firm'; scopeId: string }) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          String(url).endsWith('/lookup')
            ? jsonResponse(200, {
                scopeType: 'partner', scopeName: 'Sharma & Co', inviterName: 'Admin', email: 'a@test.local', fullName: 'Asha',
                roles: [{ slug: 'partner-admin', name: 'Partner Admin' }], accountExists: false, mfaRequired: false, expiresAt: '2027-01-01T00:00:00.000Z',
              })
            : jsonResponse(200, testAuthSuccess({ defaultScope })),
        ),
      ),
    );
    render(
      <I18nextProvider i18n={i18n}>
        <TestProviders>
          <MemoryRouter initialEntries={['/accept-invite']}>
            <Routes>
              <Route path="/accept-invite" element={<AcceptInvitePage />} />
              <Route path="*" element={<p>books app</p>} />
            </Routes>
          </MemoryRouter>
        </TestProviders>
      </I18nextProvider>,
    );
    const user = userEvent.setup();
    expect(await screen.findByText('Admin invited you to help run the partner Sharma & Co.')).toBeInTheDocument();
    for (const field of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) await user.type(field, 'Partner@Owner98765');
    await user.click(document.querySelector<HTMLButtonElement>('form button[type="submit"]')!);
    expect(await screen.findByText('You have joined Sharma & Co')).toBeInTheDocument();
    return user;
  }

  it("lets an owner continue to their firm's books", async () => {
    const user = await accept({ scopeType: 'ca_firm', scopeId: FIRM });
    expect(useSessionStore.getState().status).toBe('anonymous');
    await user.click(screen.getByRole('button', { name: "Open the firm's books" }));
    expect(await screen.findByText('books app')).toBeInTheDocument();
    await waitFor(() => expect(useSessionStore.getState().actingContext).toEqual({ kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM }));
  });

  it('offers partner-only staff no way into the books', async () => {
    await accept({ scopeType: 'partner', scopeId: FIRM });
    expect(screen.queryByRole('button', { name: "Open the firm's books" })).not.toBeInTheDocument();
  });
});
