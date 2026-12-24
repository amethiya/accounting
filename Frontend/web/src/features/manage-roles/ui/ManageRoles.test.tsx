import type { RoleCatalogue, RoleCatalogueItem } from '@books/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ManageRoles } from './ManageRoles.js';
import { createCustomRole, deleteCustomRole, getRoleCatalogue, updateCustomRole } from '../../../shared/api/customRoles.js';
import { ApiError } from '../../../shared/api/index.js';
import { useEntitlementsView } from '../../../shared/lib/entitlements.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

vi.mock('../../../shared/api/customRoles.js', async (original) => ({
  ...(await original<object>()),
  getRoleCatalogue: vi.fn(),
  createCustomRole: vi.fn(),
  updateCustomRole: vi.fn(),
  deleteCustomRole: vi.fn(),
}));
vi.mock('../../../shared/lib/entitlements.js', () => ({ useEntitlementsView: vi.fn() }));

const role = (over: Partial<RoleCatalogueItem>): RoleCatalogueItem => ({
  id: '11111111-1111-4111-8111-111111111111', name: 'Sales User', description: 'Sells', kind: 'built_in', basedOnName: null,
  permissionKeys: ['sales.create', 'sales.view'], memberCount: 2, offered: true, withinReach: true, version: 1, ...over,
});
const SALES = role({});
const OWNER = role({ id: '22222222-2222-4222-8222-222222222222', name: 'Business Owner', permissionKeys: ['gst.view', 'plans.view', 'sales.view'], memberCount: 1 });
const MINE = role({ id: '33333333-3333-4333-8333-333333333333', name: 'Cashier', kind: 'own', basedOnName: 'Sales User', permissionKeys: ['sales.view'], memberCount: 1, version: 4 });
const catalogue = (over: Partial<RoleCatalogue> = {}): RoleCatalogue => ({
  roles: [OWNER, SALES, MINE], grantableKeys: ['gst.view', 'sales.approve', 'sales.create', 'sales.view'], can: { create: true, edit: true, delete: true }, ...over,
});
const scope = { kind: 'company', companyId: 'company-1' } as const;

function show(data = catalogue()) {
  vi.mocked(getRoleCatalogue).mockResolvedValue(data);
  render(<TranslatedTestProviders><ManageRoles scope={scope} /></TranslatedTestProviders>);
  return userEvent.setup();
}
const drawer = () => screen.findByRole('dialog');
const box = (panel: HTMLElement, part: string, action: string) => within(within(panel).getByRole('group', { name: part })).getByRole('checkbox', { name: action });

describe('ManageRoles', () => {
  beforeAll(() => initTestI18n('roles', 'common', 'errors'));
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useEntitlementsView).mockReturnValue(undefined);
  });

  it('lets only your own roles be changed, and says in words what a role allows', async () => {
    const user = show();
    expect(await screen.findByRole('button', { name: 'Edit Cashier' })).toBeInTheDocument();
    expect(screen.getByText(/Copied from Sales User/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Sales User' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Sales User' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See what it allows Sales User' }));
    expect(within(await drawer()).getByText('See, Add')).toBeInTheDocument();
  });

  it('makes a role from a copy, ticking See along with an action', async () => {
    vi.mocked(createCustomRole).mockResolvedValue(catalogue());
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'Copy Sales User' }));
    const panel = await drawer();
    expect(within(panel).getByRole('textbox', { name: /Name/ })).toHaveValue('Sales User (copy)');
    expect(box(panel, 'Sales', 'Add')).toBeChecked();
    await user.click(box(panel, 'Sales', 'See'));
    expect(box(panel, 'Sales', 'Add')).not.toBeChecked();
    await user.click(box(panel, 'Sales', 'Approve'));
    expect(box(panel, 'Sales', 'See')).toBeChecked();
    await user.click(within(panel).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(createCustomRole).toHaveBeenCalledWith(scope, { name: 'Sales User (copy)', description: 'Sells', permissionKeys: ['sales.approve', 'sales.view'], basedOnRoleId: SALES.id }),
    );
  });

  it('says when a copied role had rights the person cannot give', async () => {
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'Copy Business Owner' }));
    const panel = await drawer();
    expect(within(panel).getByText(/Some rights of this role are left out/)).toBeInTheDocument();
    expect(within(panel).queryByRole('group', { name: 'Plans and billing' })).not.toBeInTheDocument();
  });

  it('asks for a name and at least one tick', async () => {
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'New role' }));
    const panel = await drawer();
    await user.click(within(panel).getByRole('button', { name: 'Save' }));
    expect(within(panel).getByText('Give the role a name.')).toBeInTheDocument();
    expect(within(panel).getByText('Tick at least one thing.')).toBeInTheDocument();
    expect(createCustomRole).not.toHaveBeenCalled();
  });

  it('warns how many people a change reaches, sends the version, and shows a refusal', async () => {
    vi.mocked(updateCustomRole).mockRejectedValue(
      new ApiError(409, 'CONFLICT', 'raw text', undefined, { reason: 'CUSTOM_ROLE_NEEDED_BY_RULE', params: { rule: 'Big bills' } }),
    );
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'Edit Cashier' }));
    const panel = await drawer();
    expect(within(panel).getByText(/1 person has this role/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateCustomRole).toHaveBeenCalledWith(scope, MINE.id, { name: 'Cashier', description: 'Sells', permissionKeys: ['sales.view'], expectedVersion: 4 }));
    expect(await within(panel).findByText(/"Big bills" needs this role/)).toBeInTheDocument();
  });

  it('deletes after a confirmation', async () => {
    vi.mocked(deleteCustomRole).mockResolvedValue(catalogue());
    const user = show();
    await user.click(await screen.findByRole('button', { name: 'Delete Cashier' }));
    await user.click(within(await screen.findByRole('alertdialog').catch(drawer)).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleteCustomRole).toHaveBeenCalledWith(scope, MINE.id));
  });

  it('keeps reading and deleting, but not making, when the plan does not include it', async () => {
    vi.mocked(useEntitlementsView).mockReturnValue({ lockedFeatures: ['feature.custom_roles'] } as never);
    show();
    expect(await screen.findByText("Your plan doesn't include making roles")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(New role|Copy|Edit)/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Cashier' })).toBeInTheDocument();
  });
});
