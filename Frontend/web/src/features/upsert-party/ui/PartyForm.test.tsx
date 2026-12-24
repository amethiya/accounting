import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { PartyForm } from './PartyForm.js';
import { onePage, renderModulePage, testParty } from '../../../shared/testing/moduleTestUtils.js';

it('says when another party already has the GSTIN, and still lets it be saved', async () => {
  const gstin = '27AAPFU0939F1ZV';
  await renderModulePage(<PartyForm mode="create" defaultPartyType="customer" onSaved={() => undefined} onCancel={() => undefined} />, {
    permissions: ['masters.view', 'masters.create'],
    api: { 'GET /masters/parties': onePage([testParty('00000000-0000-4000-8000-000000000009', 'Asha Traders', { gstin })]) },
  });
  await userEvent.setup().type(await screen.findByRole('textbox', { name: /GSTIN/ }), gstin);
  expect(await screen.findByText(/Asha Traders/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Save/ })).toBeEnabled();
});
