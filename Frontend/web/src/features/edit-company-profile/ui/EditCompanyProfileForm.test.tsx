import type { CompanyProfile } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { EditCompanyProfileForm } from './EditCompanyProfileForm.js';
import { refusal, renderModulePage } from '../../../shared/testing/moduleTestUtils.js';

const profile = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Asha Traders', legalName: null, gstin: null, pan: null, addressLine1: '1 Main Road', addressLine2: null, city: 'Pune',
  stateCode: '27', pincode: '411001', phone: '9876543210', email: 'asha@example.com', financialYearStartMonth: 4, entityType: null, updatedAt: '2026-01-01T00:00:00.000Z',
} as CompanyProfile;

it('asks before changing the state once bills are posted, then sends the yes', async () => {
  const url = `PUT /companies/${profile.id}/profile`;
  const page = await renderModulePage(<EditCompanyProfileForm profile={profile} fyStartLocked={false} />, {
    permissions: ['company.edit'],
    api: { [url]: ({ body }: { body: unknown }) => ((body as { confirmStateChange?: boolean }).confirmStateChange ? profile : refusal(409, 'CONFLICT', 'COMPANY_STATE_CHANGE_UNCONFIRMED')) },
  });
  const user = userEvent.setup();
  await user.type(await screen.findByRole('textbox', { name: /City/ }), 'x');
  await user.click(screen.getByRole('button', { name: /^Save/ }));
  const ask = within(await screen.findByRole('alertdialog'));
  expect(page.sent()).toHaveLength(1);
  await user.click(ask.getAllByRole('button').at(-1)!);
  await waitFor(() => expect(page.sent()).toHaveLength(2));
  expect(page.sent()[1]?.body).toMatchObject({ city: 'Punex', confirmStateChange: true });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
});
