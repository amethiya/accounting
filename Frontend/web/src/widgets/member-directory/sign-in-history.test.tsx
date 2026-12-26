import type { SignInItem } from '@books/shared';
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { SignInHistory } from './SignInHistory.js';
import { onePage, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const ID = '00000000-0000-4000-8000-000000000001';
const user = { id: ID, name: 'Asha', login: 'asha@example.com' };
const row = (over: Partial<SignInItem>): SignInItem => ({ id: '1', user, at: '2026-06-01T10:00:00.000Z', result: 'signed_in', failure: null, device: 'Chrome on Windows', ipAddress: '10.0.0.1', endedAt: null, end: null, ...over });

it('says who is signed in, how a sign-in ended, and which tries failed', async () => {
  await renderModulePage(<SignInHistory scope={{ kind: 'company', companyId: ID }} />, {
    permissions: ['users.view'],
    api: {
      [`GET /companies/${ID}/members`]: onePage([]),
      [`GET /companies/${ID}/sign-ins`]: onePage([row({}), row({ id: '2', endedAt: '2026-06-01T11:00:00.000Z', end: 'superseded' }), row({ id: '3', result: 'failed', failure: 'bad_password', device: null })]),
    },
  });
  expect((await screen.findAllByText('Signed in now')).length).toBeGreaterThan(0);
  expect(screen.getAllByText('Signed in on another device').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Wrong password').length).toBeGreaterThan(0);
});
