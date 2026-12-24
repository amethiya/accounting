import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyGroupForm } from './CompanyGroupForm.js';
import { ApiError } from '../../../shared/api/client.js';
import { createCompanyGroup, listGroupCompanyOptions, updateCompanyGroup } from '../../../shared/api/companyGroups.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

vi.mock('../../../shared/api/companyGroups.js', async (original) => ({
  ...(await original<object>()), createCompanyGroup: vi.fn(), updateCompanyGroup: vi.fn(), listGroupCompanyOptions: vi.fn(),
}));
vi.mock('../../../shared/hooks/useCompanyKey.js', () => ({ useCompanyKey: () => 'company-1' }));

const A = { id: 'a', name: 'Alpha' };
const B = { id: 'b', name: 'Beta' };
const group = { id: 'g', name: 'Both', version: 3, companies: [A, { id: 'x', name: null }] };
const show = (target: typeof group | null = null) => {
  const onSaved = vi.fn();
  render(<TranslatedTestProviders><CompanyGroupForm group={target} onSaved={onSaved} onCancel={vi.fn()} /></TranslatedTestProviders>);
  return onSaved;
};
const pick = async (name: string) => {
  await userEvent.type(screen.getByRole('combobox'), name);
  await userEvent.click(await screen.findByRole('option', { name }));
};
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('CompanyGroupForm', () => {
  beforeAll(() => initTestI18n('groupReports', 'reports', 'errors'));
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listGroupCompanyOptions).mockResolvedValue({ companies: [A, B] });
  });

  it('needs a name and two companies', async () => {
    show();
    await pick('Alpha');
    await save();
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Add at least two companies.')).toBeInTheDocument();
    expect(createCompanyGroup).not.toHaveBeenCalled();
  });

  it('saves the companies in the order they were added', async () => {
    vi.mocked(createCompanyGroup).mockResolvedValue({ ...group, id: 'new' });
    const onSaved = show();
    await userEvent.type(screen.getByLabelText(/^Name/), ' Mine ');
    await pick('Beta');
    await pick('Alpha');
    await save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('new'));
    expect(createCompanyGroup).toHaveBeenCalledWith({ name: 'Mine', companyIds: ['b', 'a'] });
  });

  it('lets a company the person can no longer open be removed', async () => {
    vi.mocked(updateCompanyGroup).mockResolvedValue(group);
    show(group);
    await userEvent.click(screen.getByRole('button', { name: 'Remove A company you cannot open' }));
    await pick('Beta');
    await save();
    await waitFor(() => expect(updateCompanyGroup).toHaveBeenCalledWith('g', { name: 'Both', companyIds: ['a', 'b'], expectedVersion: 3 }));
  });

  it('puts a taken name on the name field', async () => {
    vi.mocked(updateCompanyGroup).mockRejectedValue(new ApiError(409, 'CONFLICT', 'x', undefined, { reason: 'GROUP_NAME_TAKEN' }));
    show(group);
    await save();
    expect(await screen.findByText('You already have a group with this name.')).toBeInTheDocument();
  });
});
