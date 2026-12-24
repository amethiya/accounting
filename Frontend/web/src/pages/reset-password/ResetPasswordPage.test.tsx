import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ForgotPasswordPage } from './ForgotPasswordPage.js';
import { ResetPasswordPage } from './ResetPasswordPage.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { errorResponse, resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

const show = (page: React.ReactElement) =>
  render(
    <TranslatedTestProviders>
      <MemoryRouter>{page}</MemoryRouter>
    </TranslatedTestProviders>,
  );
const done = () => new Response(null, { status: 204 });

describe('a forgotten password', () => {
  beforeAll(() => loadTestStrings('auth'));
  beforeEach(() => resetSessionForTest());
  afterEach(() => {
    vi.unstubAllGlobals();
    window.location.hash = '';
  });

  it('asks for the email and says what happens next', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(done());
    vi.stubGlobal('fetch', send);
    show(<ForgotPasswordPage />);
    await userEvent.type(screen.getByRole('textbox'), 'asha@shop.in{Enter}');
    expect(await screen.findByText(/asha@shop\.in/)).toBeInTheDocument();
    expect(JSON.parse(String(send.mock.calls[0]![1]!.body))).toEqual({ email: 'asha@shop.in' });
  });

  it('sets a new password with the token from the link, and takes the token out of the address', async () => {
    window.location.hash = '#token=abc';
    const send = vi.fn<typeof fetch>().mockResolvedValue(done());
    vi.stubGlobal('fetch', send);
    const { container } = show(<ResetPasswordPage />);
    expect(window.location.hash).toBe('');
    const [first, again] = [...container.querySelectorAll<HTMLInputElement>('input[type="password"]')];
    await userEvent.type(first!, 'Another@12345');
    await userEvent.type(again!, 'Different@12345{Enter}');
    expect(send).not.toHaveBeenCalled();
    await userEvent.clear(again!);
    await userEvent.type(again!, 'Another@12345{Enter}');
    await vi.waitFor(() => expect(JSON.parse(String(send.mock.calls[0]![1]!.body))).toEqual({ token: 'abc', newPassword: 'Another@12345' }));
  });

  it('offers a new link when this one was used or is too old', async () => {
    window.location.hash = '#token=old';
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(errorResponse(404, 'NOT_FOUND', 'x', 'AUTH_RESET_LINK_INVALID')));
    const { container } = show(<ResetPasswordPage />);
    const [first, again] = [...container.querySelectorAll<HTMLInputElement>('input[type="password"]')];
    await userEvent.type(first!, 'Another@12345');
    await userEvent.type(again!, 'Another@12345{Enter}');
    expect(await screen.findByRole('link', { name: /new link/i })).toHaveAttribute('href', '/forgot-password');
  });
});
