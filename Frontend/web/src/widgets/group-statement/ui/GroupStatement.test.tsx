import type { GroupReportView } from '@books/shared';
import { render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { GroupStatement } from './GroupStatement.js';
import { initTestI18n } from '../../../shared/testing/initTestI18n.js';
import { TestProviders } from '../../../shared/testing/renderTestUtils.js';

const report: GroupReportView = {
  group: { id: 'g', name: 'All' }, kind: 'balance_sheet', dateFrom: '2026-04-01', dateTo: '2026-12-31',
  companies: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }],
  sections: [
    { key: 'liabilities', rows: [], total: { amounts: ['0.00', '0.00'], adjustment: '0.00', total: '0.00' } },
    {
      key: 'assets',
      rows: [
        { key: 'current_assets', name: 'Current Assets', depth: 0, amounts: ['100.00', '50.00'], adjustment: '-20.00', total: '130.00' },
        { key: 'stock-closing', name: 'x', labelKey: 'row.closingStock', depth: 0, amounts: ['5.00', '0.00'], adjustment: '0.00', total: '5.00' },
      ],
      total: { amounts: ['105.00', '50.00'], adjustment: '-20.00', total: '135.00' },
    },
  ],
  results: [], balanced: true, adjustmentCount: 1, warnings: [],
};
const show = (over: Partial<GroupReportView> = {}) => render(<TestProviders><GroupStatement report={{ ...report, ...over }} /></TestProviders>);
const cellsOf = (name: string) => within(screen.getByRole('row', { name: new RegExp(name) })).getAllByRole('cell').map((c) => c.textContent);

describe('GroupStatement', () => {
  beforeAll(() => initTestI18n('groupReports', 'reports'));

  it('gives every company a column, then adjustments, then the group total', () => {
    show();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(expect.arrayContaining(['Alpha', 'Beta', 'Adjustments', 'Group total']));
    expect(cellsOf('Current Assets')).toEqual(['₹100.00', '₹50.00', '-₹20.00', '₹130.00']);
    expect(cellsOf('Closing stock')[1]).toBe('—');
  });

  it('leaves the adjustments column out when there are none', () => {
    show({ adjustmentCount: 0 });
    expect(screen.queryByRole('columnheader', { name: 'Adjustments' })).not.toBeInTheDocument();
    expect(cellsOf('Current Assets')).toHaveLength(3);
  });

  it('says so when the two sides do not match, and names the company of a warning', () => {
    show({ balanced: false, warnings: [{ companyName: 'Beta', code: 'REPORTS_STOCK_COST_MISSING' }] });
    expect(screen.getByText(/two sides do not match/)).toBeInTheDocument();
    expect(screen.getByText(/^Beta: Some items have no cost/)).toBeInTheDocument();
  });

  it('marks trial balance figures debit or credit', () => {
    const f = { amounts: ['10.00', '-10.00'], adjustment: '0.00', total: '0.00' };
    show({ kind: 'trial_balance', sections: [{ key: 'accounts', rows: [{ key: 'k', name: 'Loans', depth: 0, ...f }], total: f }] });
    expect(cellsOf('Loans')[0]).toMatch(/Dr/);
    expect(cellsOf('Loans')[1]).toMatch(/Cr/);
  });

  it('shows an empty state when no company has figures', () => {
    show({ sections: [] });
    expect(screen.getByText('No figures in this period')).toBeInTheDocument();
  });
});
