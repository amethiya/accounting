import type { ApprovalRulesResponse } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ManageApprovalRules } from './ManageApprovalRules.js';
import { createApprovalRule, deleteApprovalRule, getApprovalRules } from '../../../shared/api/settings.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

vi.mock('../../../shared/api/settings.js', async (original) => ({
  ...(await original<object>()),
  getApprovalRules: vi.fn(),
  createApprovalRule: vi.fn(),
  updateApprovalRule: vi.fn(),
  deleteApprovalRule: vi.fn(),
}));
vi.mock('../../../shared/hooks/useCompanyKey.js', () => ({ useCompanyKey: () => 'company-1' }));

const OWNER = { id: '11111111-1111-4111-8111-111111111111', slug: 'business-owner', name: 'Business Owner' };
const MANAGER = { id: '22222222-2222-4222-8222-222222222222', slug: 'accountant-manager', name: 'Accountant Manager' };
const view = (rules: ApprovalRulesResponse['rules'] = []): ApprovalRulesResponse => ({
  rules,
  roleOptions: [OWNER, MANAGER].map((r) => ({ ...r, route: 'company' as const, approveModules: ['accounting', 'banking'] })),
  managingFirm: null,
});
const RULE: ApprovalRulesResponse['rules'][number] = {
  id: '33333333-3333-4333-8333-333333333333', name: 'Big payments', route: 'company', documentType: 'payment',
  minAmount: '100000.00', maxAmount: null, isActive: true, version: 1,
  steps: [{ level: 1, role: MANAGER }, { level: 2, role: OWNER }],
};
const show = (canEdit = true) => render(<TranslatedTestProviders><ManageApprovalRules canEdit={canEdit} /></TranslatedTestProviders>);

describe('ManageApprovalRules', () => {
  beforeAll(() => initTestI18n('settings', 'enums'));
  beforeEach(() => vi.clearAllMocks());

  it('shows each rule with its levels in order', async () => {
    vi.mocked(getApprovalRules).mockResolvedValue(view([RULE]));
    show();
    expect(await screen.findByRole('heading', { name: 'Big payments' })).toBeInTheDocument();
    const levels = screen.getAllByText(/^Level \d$/).map((el) => el.parentElement?.textContent);
    expect(levels).toEqual(['Level 1Accountant Manager', 'Level 2Business Owner']);
  });

  it('is read-only without settings.edit', async () => {
    vi.mocked(getApprovalRules).mockResolvedValue(view([RULE]));
    show(false);
    await screen.findByRole('heading', { name: 'Big payments' });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not save a rule without a name, or without a role on every level', async () => {
    vi.mocked(getApprovalRules).mockResolvedValue(view());
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'New rule' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Choose a role for every level.')).toBeInTheDocument();
    expect(createApprovalRule).not.toHaveBeenCalled();
  });

  it('sends the roles in level order', async () => {
    vi.mocked(getApprovalRules).mockResolvedValue(view());
    vi.mocked(createApprovalRule).mockResolvedValue(view([RULE]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: 'New rule' }));
    await user.type(screen.getByLabelText(/Rule name/), 'Big payments');
    await user.click(screen.getByRole('button', { name: 'Add level' }));
    for (const [level, name] of [['Level 1', 'Accountant Manager'], ['Level 2', 'Business Owner']] as const) {
      await user.click(screen.getByRole('combobox', { name: level }));
      await user.click(await screen.findByRole('option', { name }));
    }
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(createApprovalRule).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createApprovalRule).mock.calls[0]?.[0]).toEqual({
      name: 'Big payments', route: 'company', documentType: null, minAmount: '0.00', maxAmount: null, isActive: true, roleIds: [MANAGER.id, OWNER.id],
    });
  });

  it('asks before deleting', async () => {
    vi.mocked(getApprovalRules).mockResolvedValue(view([RULE]));
    vi.mocked(deleteApprovalRule).mockResolvedValue(view());
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('button', { name: /Delete Big payments/ }));
    expect(deleteApprovalRule).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleteApprovalRule).toHaveBeenCalledWith(RULE.id));
  });
});
