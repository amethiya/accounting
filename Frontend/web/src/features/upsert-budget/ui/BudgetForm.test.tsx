import type { BudgetDetailView, BudgetListResponse } from '@books/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { BudgetForm } from './BudgetForm.js';
import { createBudget, updateBudget } from '../../../shared/api/budgets.js';
import { ApiError } from '../../../shared/api/client.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TestProviders } from '../../../shared/testing/renderTestUtils.js';

vi.mock('../../../shared/api/budgets.js', async (original) => ({ ...(await original<object>()), createBudget: vi.fn(), updateBudget: vi.fn() }));
vi.mock('../../../shared/hooks/useCompanyKey.js', () => ({ useCompanyKey: () => 'company-1' }));
vi.mock('../../../entities/cost-centre/index.js', () => ({ useCostCentreOptions: () => [{ id: 'c1111111-1111-4111-8111-111111111111', name: 'Pune' }] }));

const RENT = { id: '11111111-1111-4111-8111-111111111111', name: 'Rent', groupName: 'Indirect Expenses', nature: 'expense' as const };
const options: Pick<BudgetListResponse, 'ledgers' | 'years'> = { ledgers: [RENT], years: [{ yearStart: '2026-04-01', label: '2026-27' }] };
const saved = { id: 'b1', name: 'Main', version: 1 } as BudgetDetailView;
const show = (budget: BudgetDetailView | null = null) => {
  const onSaved = vi.fn();
  render(
    <TestProviders>
      <BudgetForm budget={budget} options={options} defaultYearStart="2026-04-01" onSaved={onSaved} onCancel={vi.fn()} />
    </TestProviders>,
  );
  return onSaved;
};

describe('BudgetForm', () => {
  beforeAll(() => initTestI18n('budgets', 'errors', 'validation'));
  beforeEach(() => vi.clearAllMocks());

  it('asks for a name and at least one ledger', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one ledger.')).toBeInTheDocument();
    expect(createBudget).not.toHaveBeenCalled();
  });

  it('fills the year from the first month and sends twelve amounts', async () => {
    vi.mocked(createBudget).mockResolvedValue(saved);
    const user = userEvent.setup();
    const onSaved = show();
    await user.type(screen.getByLabelText(/^Name/), 'Main');
    await user.click(screen.getByRole('combobox', { name: 'Add a ledger' }));
    await user.click(await screen.findByRole('option', { name: /Rent/ }));
    const cells = screen.getAllByRole('textbox', { name: /^Rent, / });
    expect(cells).toHaveLength(12);
    await user.type(cells[0]!, '1000.50');
    await user.click(screen.getByRole('button', { name: /Copy first month to all/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('b1'));
    const body = vi.mocked(createBudget).mock.calls[0]![0];
    expect(body).toMatchObject({ name: 'Main', yearStart: '2026-04-01', costCentreId: null });
    expect(body.lines).toEqual([{ ledgerId: RENT.id, amounts: Array.from({ length: 12 }, () => '1000.50') }]);
  });

  it('refuses an amount that is not money', async () => {
    const user = userEvent.setup();
    show({ ...saved, yearStart: '2026-04-01', yearLabel: '2026-27', costCentre: null, lines: [{ ledger: RENT, total: '0.00', amounts: Array.from({ length: 12 }, () => '0.00') }] } as never);
    await user.type(screen.getAllByRole('textbox', { name: /^Rent, / })[3]!, '12.345');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/Some amounts are not valid/)).toBeInTheDocument();
    expect(updateBudget).not.toHaveBeenCalled();
  });

  it('puts a taken name on the name field', async () => {
    vi.mocked(updateBudget).mockRejectedValue(new ApiError(409, 'CONFLICT', 'x', undefined, { reason: 'BUDGET_NAME_TAKEN' }));
    show({ ...saved, yearStart: '2026-04-01', yearLabel: '2026-27', costCentre: null, lines: [{ ledger: RENT, total: '0.00', amounts: Array.from({ length: 12 }, () => '5.00') }] } as never);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/already has a budget with this name|already exists/)).toBeInTheDocument();
  });
});
