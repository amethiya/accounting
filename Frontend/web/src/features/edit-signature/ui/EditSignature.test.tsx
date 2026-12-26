import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { EditSignature } from './EditSignature.js';
import { refusal, renderModulePage } from '../../../shared/testing/moduleTestUtils.js';

const GET = 'GET /settings/signature';
const none = { image: null, certificate: null };
const certificate = { name: 'Asha Test', issuer: 'Test Authority', validFrom: '2025-01-01T00:00:00.000Z', validTo: '2026-01-01T00:00:00.000Z', inForce: false };

it('says when the certificate has stopped signing', async () => {
  await renderModulePage(<EditSignature canEdit />, { permissions: ['settings.view'], api: { [GET]: { image: null, certificate } } });
  expect(await screen.findByText('Asha Test')).toBeInTheDocument();
  expect(screen.getByText('Not signing')).toBeInTheDocument();
  expect(screen.getByText(/print without a digital signature/)).toBeInTheDocument();
});

it('clears the password when the certificate is refused', async () => {
  const page = await renderModulePage(<EditSignature canEdit />, { permissions: ['settings.view'], api: { [GET]: none, 'PUT /settings/signature/certificate': () => refusal(422, 'VALIDATION_FAILED', 'SETTINGS_CERTIFICATE_UNREADABLE') } });
  fireEvent.click(await screen.findByRole('button', { name: 'Add certificate' }));
  fireEvent.change(await screen.findByLabelText(/Certificate file/), { target: { files: [new File(['x'], 'me.pfx')] } });
  const password = screen.getByLabelText(/Certificate password/);
  fireEvent.change(password, { target: { value: 'wrong' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save certificate' }));
  expect(await screen.findByText(/could not be opened/)).toBeInTheDocument();
  await waitFor(() => expect(password).toHaveValue(''));
  expect(page.sent().some((r) => r.method === 'PUT')).toBe(true);
});

it('offers no change to someone who may only look', async () => {
  await renderModulePage(<EditSignature canEdit={false} />, { permissions: ['settings.view'], api: { [GET]: none } });
  expect(await screen.findByText('No signature yet')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});
