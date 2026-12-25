import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoginPage } from './LoginPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { errorResponse, jsonResponse, resetSessionForTest, testAuthSuccess } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

const LOCKED = 'This account is temporarily locked after too many failed attempts. Try again later.';
const WRONG_PASSWORD = 'Incorrect email, mobile number or password.';

/**
 * T-0208 ticket test list — "Login flow, real contract": a first response of
 * `{ mfaRequired: true }` reveals the code field and resubmits the *same*
 * credentials plus `mfaCode` in one call (not a separate challenge-token
 * exchange); a success response populates the store; `ACCOUNT_LOCKED` renders
 * a distinct message from a wrong-password error.
 */
describe('LoginPage — real login contract', () => {
  beforeAll(() => loadTestStrings('auth'));

  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'anonymous' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderLoginPage() {
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
  }

  it('reveals the code field on mfaRequired and resubmits the same credentials plus mfaCode in one call', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { mfaRequired: true }));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, testAuthSuccess()));
    vi.stubGlobal('fetch', fetchMock);

    renderLoginPage();

    expect(screen.queryByLabelText('Authentication code')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Email or mobile number'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'Demo@1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByLabelText('Authentication code')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText('Authentication code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    // One call, not a separate challenge-token exchange: same email/password
    // as the first attempt, plus the code, submitted together.
    const secondCallInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    const secondBody = JSON.parse(secondCallInit.body as string) as Record<string, unknown>;
    expect(secondBody).toEqual({
      email: 'demo@booksERP.dev',
      password: 'Demo@1234',
      mfaCode: '123456',
    });
    const secondUrl = fetchMock.mock.calls[1]?.[0] as string;
    expect(String(secondUrl)).toContain('/auth/login');
  });

  it('populates the session store on a success response', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        200,
        testAuthSuccess({ permissions: ['sales.create'], user: { id: 'user-7', email: 'demo@booksERP.dev', fullName: 'Demo User', mfaEnabled: false } }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderLoginPage();

    await user.type(screen.getByLabelText('Email or mobile number'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'Demo@1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(useSessionStore.getState().status).toBe('authenticated'));
    expect(useSessionStore.getState().user?.id).toBe('user-7');
    expect(useSessionStore.getState().permissions).toEqual(['sales.create']);
  });

  it('renders a distinct ACCOUNT_LOCKED message from a wrong-password error', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(errorResponse(401, 'ACCOUNT_LOCKED', 'This account is temporarily locked. Try again later.', 'AUTH_ACCOUNT_LOCKED'));
    vi.stubGlobal('fetch', fetchMock);

    renderLoginPage();

    await user.type(screen.getByLabelText('Email or mobile number'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(LOCKED)).toBeInTheDocument();
    expect(screen.queryByText(WRONG_PASSWORD)).not.toBeInTheDocument();
  });

  it('renders a distinct wrong-password message from ACCOUNT_LOCKED', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(errorResponse(401, 'UNAUTHENTICATED', 'Invalid email or password.', 'AUTH_INVALID_CREDENTIALS'));
    vi.stubGlobal('fetch', fetchMock);

    renderLoginPage();

    await user.type(screen.getByLabelText('Email or mobile number'), 'demo@booksERP.dev');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(WRONG_PASSWORD)).toBeInTheDocument();
    expect(screen.queryByText(LOCKED)).not.toBeInTheDocument();
  });

  it('signs in with a mobile number, asking for an own password in place of the first one', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    fetchMock.mockResolvedValueOnce(errorResponse(403, 'FORBIDDEN', 'Choose your own password.', 'AUTH_PASSWORD_CHANGE_REQUIRED'));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, testAuthSuccess()));
    vi.stubGlobal('fetch', fetchMock);
    renderLoginPage();

    await user.type(screen.getByLabelText('Email or mobile number'), '98765 43210');
    await user.type(screen.getByLabelText('Password'), 'abcd-efgh-2345');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await user.type(await screen.findByLabelText('New password'), 'my own password');
    await user.type(screen.getByLabelText('New password again'), 'something else');
    await user.click(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(await screen.findByText('The two passwords are not the same')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.clear(screen.getByLabelText('New password again'));
    await user.type(screen.getByLabelText('New password again'), 'my own password');
    await user.click(screen.getByRole('button', { name: 'Save and sign in' }));
    await waitFor(() => expect(useSessionStore.getState().status).toBe('authenticated'));
    const body = JSON.parse((fetchMock.mock.calls[1]?.[1] as RequestInit).body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ email: '98765 43210', password: 'abcd-efgh-2345', newPassword: 'my own password' });
  });

  it('refuses something that is neither an email nor a mobile number before asking the server', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderLoginPage();
    await user.type(screen.getByLabelText('Email or mobile number'), '12345');
    await user.type(screen.getByLabelText('Password'), 'whatever');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address or a 10-digit mobile number')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
