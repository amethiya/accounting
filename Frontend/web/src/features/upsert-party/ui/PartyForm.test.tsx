import { screen, waitFor } from '@testing-library/react';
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

it('keeps the short name, registration numbers and bank details of a party', async () => {
  const saved = testParty('00000000-0000-4000-8000-000000000009', 'Asha Traders', {});
  const page = await renderModulePage(<PartyForm mode="edit" defaultPartyType="customer" party={saved} onSaved={() => undefined} onCancel={() => undefined} />, {
    permissions: ['masters.view', 'masters.edit'],
    api: { [`PATCH /masters/parties/${saved.id}`]: saved, [`GET /masters/parties/${saved.id}`]: saved },
  });
  const user = userEvent.setup();
  await user.type(await screen.findByRole('textbox', { name: /Short name/ }), 'AT Pune');
  await user.type(screen.getByRole('textbox', { name: /Udyam/ }), 'udyam-mh-12-0012345');
  await user.type(screen.getByRole('textbox', { name: /IFSC/ }), 'sbin0000123');
  await user.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]?.body).toMatchObject({ alias: 'AT Pune', udyamNumber: 'UDYAM-MH-12-0012345', bankIfsc: 'SBIN0000123' });
});
