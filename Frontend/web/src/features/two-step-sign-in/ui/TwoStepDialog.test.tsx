import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { TwoStepDialog } from './TwoStepDialog.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { loadTestStrings } from '../../../shared/testing/loadTestStrings.js';
import { errorResponse, jsonResponse, resetSessionForTest } from '../../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

const CODES = ['aaaa-1111', 'bbbb-2222'];

/** A small stand-in for the API: `mfaEnabled` is what the account says, and only 123456 is a right code. */
function stubApi(mfaEnabled: boolean) {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const path = new URL(input, 'http://localhost').pathname.replace('/api/v1', '');
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { code?: string }) : undefined;
      calls.push({ path, body });
      if (path === '/auth/me') {
        return Promise.resolve(jsonResponse(200, { id: '3f0e8a52-6d0f-4c55-9f43-0a3d5a1f7c11', email: 'asha@shop.in', fullName: 'Asha', isPlatformAdmin: false, mfaEnabled, permissions: [], memberships: [] }));
      }
      if (path === '/auth/mfa/enroll') return Promise.resolve(jsonResponse(200, { otpauthUrl: 'otpauth://x', secret: 'ABCDEF', qr: 'data:image/svg+xml;base64,AAAA' }));
      if (path === '/auth/mfa/verify') return Promise.resolve(body?.code === '123456' ? jsonResponse(200, { recoveryCodes: CODES }) : errorResponse(401, 'UNAUTHORIZED', 'x', 'AUTH_MFA_CODE_INVALID'));
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
  return calls;
}

const show = (onClose = vi.fn()) => {
  render(
    <TranslatedTestProviders>
      <TwoStepDialog onClose={onClose} />
    </TranslatedTestProviders>,
  );
  return onClose;
};

describe('two-step sign-in', () => {
  beforeAll(() => loadTestStrings('auth'));
  beforeEach(() => resetSessionForTest());
  afterEach(() => vi.unstubAllGlobals());

  it('turns on with the password and a code, and only closes once the recovery codes are saved', async () => {
    const calls = stubApi(false);
    const user = userEvent.setup();
    const onClose = show();
    await user.type(await screen.findByLabelText(/password/i, { selector: 'input' }), 'Secret@12345{Enter}');
    expect(await screen.findByRole('img', { name: /QR code/ })).toHaveAttribute('src', 'data:image/svg+xml;base64,AAAA');

    const code = screen.getByLabelText(/6-digit code/);
    await user.type(code, '12{Enter}');
    expect(calls.filter((c) => c.path === '/auth/mfa/verify')).toHaveLength(0);
    await user.clear(code);
    await user.type(code, '999999{Enter}');
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/auth/mfa/verify')).toHaveLength(1));
    expect(screen.queryByText(CODES[0]!)).toBeNull();
    await user.clear(code);
    await user.type(code, '123 456{Enter}');

    expect(await screen.findByText(CODES[0]!)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'I have saved them' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('turns off with the password, which signs this device out', async () => {
    useSessionStore.setState({ status: 'authenticated', accessToken: 'token' });
    const calls = stubApi(true);
    show();
    await screen.findByText('Two-step sign-in is on');
    await userEvent.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'Secret@12345{Enter}');
    await vi.waitFor(() => expect(useSessionStore.getState().status).not.toBe('authenticated'));
    expect(calls).toContainEqual({ path: '/auth/mfa/disable', body: { password: 'Secret@12345' } });
  });
});
