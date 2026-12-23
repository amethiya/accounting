import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupAdjustments } from './GroupAdjustments.js';
import { createGroupAdjustment, deleteGroupAdjustment, listGroupAdjustments } from '../../../shared/api/companyGroups.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TestProviders } from '../../../shared/testing/renderTestUtils.js';

vi.mock('../../../shared/api/companyGroups.js', async (original) => ({
  ...(await original<object>()), createGroupAdjustment: vi.fn(), deleteGroupAdjustment: vi.fn(), listGroupAdjustments: vi.fn(),
}));
vi.mock('../../../shared/hooks/useCompanyKey.js', () => ({ useCompanyKey: () => 'company-1' }));

const accounts = [{ key: 'sales_accounts', name: 'Sales Accounts', nature: 'income' as const }, { key: 'purchase_accounts', name: 'Purchase Accounts', nature: 'expense' as const }];
const data = {
  accounts,
  adjustments: [{ id: 'adj', date: '2026-12-01', description: 'Old one', lines: [{ accountKey: 'sales_accounts', accountName: 'Sales Accounts', debit: '5.00', credit: '0.00' }] }],
};
const fill = async (credit: string) => {
  const user = userEvent.setup();
  render(<TestProviders><GroupAdjustments groupId="g" defaultDate="2026-12-31" /></TestProviders>);
  await user.type(await screen.findByLabelText(/^Description/), 'Between us');
  for (const [n, name] of [[1, /Sales/], [2, /Purchase/]] as const) {
    await user.click(screen.getByRole('combobox', { name: `Account group, line ${n}` }));
    await user.click(await screen.findByRole('option', { name }));
  }
  await user.type(screen.getByLabelText('Debit, line 1'), '250');
  await user.type(screen.getByLabelText('Credit, line 2'), credit);
  await user.click(screen.getByRole('button', { name: 'Save adjustment' }));
};

describe('GroupAdjustments', () => {
  beforeAll(() => initTestI18n('groupReports', 'reports', 'errors'));
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listGroupAdjustments).mockResolvedValue(data);
  });

  it('saves a balanced entry as money text', async () => {
    vi.mocked(createGroupAdjustment).mockResolvedValue(data);
    await fill('250.00');
    await waitFor(() => expect(createGroupAdjustment).toHaveBeenCalled());
    expect(vi.mocked(createGroupAdjustment).mock.calls[0]).toEqual(['g', {
      date: '2026-12-31', description: 'Between us',
      lines: [{ accountKey: 'sales_accounts', debit: '250', credit: '0.00' }, { accountKey: 'purchase_accounts', debit: '0.00', credit: '250.00' }],
    }]);
  });

  it('stops an entry whose sides differ', async () => {
    await fill('200');
    expect(await screen.findByText('Total debit and total credit must be equal.')).toBeInTheDocument();
    expect(createGroupAdjustment).not.toHaveBeenCalled();
  });

  it('asks before deleting one', async () => {
    vi.mocked(deleteGroupAdjustment).mockResolvedValue(data);
    render(<TestProviders><GroupAdjustments groupId="g" defaultDate="2026-12-31" /></TestProviders>);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Old one' }));
    expect(deleteGroupAdjustment).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete adjustment' }));
    await waitFor(() => expect(deleteGroupAdjustment).toHaveBeenCalledWith('g', 'adj'));
  });
});
