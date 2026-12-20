import type { ColumnDef } from '@tanstack/react-table';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DataTable } from './DataTable.js';
import type { SortState } from './DataTable.js';

interface Customer {
  id: string;
  name: string;
  gstin: string;
  balance: string;
}

const ROWS: Customer[] = [
  { id: '1', name: 'Acme Traders', gstin: '27AAAAA0000A1Z5', balance: '₹1,200.00 Dr' },
  { id: '2', name: 'Beta Supplies', gstin: '06BBBBB1111B1Z2', balance: '₹0.00' },
];

const COLUMNS: ColumnDef<Customer, unknown>[] = [
  {
    id: 'name',
    header: 'Name',
    accessorKey: 'name',
    meta: { sortKey: 'name', mobile: 'title' },
  },
  {
    id: 'gstin',
    header: 'GSTIN',
    accessorKey: 'gstin',
    meta: { mobile: 'subtitle' },
  },
  {
    id: 'balance',
    header: 'Opening balance',
    accessorKey: 'balance',
    meta: { align: 'right', mobile: 'detail' },
  },
];

function mockMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('DataTable', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a real table at md and above', () => {
    mockMatchMedia(true);
    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={null}
        onSortChange={() => {}}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3); // header + 2 rows
    expect(screen.getByText('Acme Traders')).toBeInTheDocument();
  });

  it('renders an accessible card list below md', () => {
    mockMatchMedia(false);
    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={null}
        onSortChange={() => {}}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Acme Traders')).toBeInTheDocument();
    expect(screen.getByText('27AAAAA0000A1Z5')).toBeInTheDocument();
  });

  it('shows 8 skeleton rows while loading, desktop', () => {
    mockMatchMedia(true);
    render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        loading
        sort={null}
        onSortChange={() => {}}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    // header row + 8 skeleton rows
    expect(screen.getAllByRole('row')).toHaveLength(9);
    expect(screen.queryByText('No customers')).not.toBeInTheDocument();
  });

  it('renders the empty state only when not loading and data is empty', () => {
    mockMatchMedia(true);
    const { rerender } = render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        loading
        sort={null}
        onSortChange={() => {}}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.queryByText('No customers')).not.toBeInTheDocument();

    rerender(
      <DataTable
        columns={COLUMNS}
        data={[]}
        loading={false}
        sort={null}
        onSortChange={() => {}}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.getByText('No customers')).toBeInTheDocument();
  });

  it('cycles aria-sort asc -> desc -> none on the sortable header', () => {
    mockMatchMedia(true);
    let sort: SortState | null = null;
    const onSortChange = vi.fn((next: SortState | null) => {
      sort = next;
    });
    const { rerender } = render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={sort}
        onSortChange={onSortChange}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );

    const header = screen.getByRole('columnheader', { name: /Name/ });
    expect(header).toHaveAttribute('aria-sort', 'none');

    screen.getByRole('button', { name: /Name/ }).click();
    expect(onSortChange).toHaveBeenCalledWith({ key: 'name', dir: 'asc' });

    rerender(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={sort}
        onSortChange={onSortChange}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );

    screen.getByRole('button', { name: /Name/ }).click();
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'name', dir: 'desc' });

    rerender(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={sort}
        onSortChange={onSortChange}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    screen.getByRole('button', { name: /Name/ }).click();
    expect(onSortChange).toHaveBeenLastCalledWith(null);
  });

  it('fires onRowClick on Enter when a row has focus', () => {
    mockMatchMedia(true);
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        loading={false}
        sort={null}
        onSortChange={() => {}}
        onRowClick={onRowClick}
        emptyState={<div>No customers</div>}
        getRowId={(r) => r.id}
      />,
    );
    const row = screen.getByText('Acme Traders').closest('tr')!;
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });
});
