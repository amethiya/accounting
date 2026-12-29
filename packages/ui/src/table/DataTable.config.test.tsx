import type { ColumnDef } from '@tanstack/react-table';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DataTable } from './DataTable.js';
import type { FilterField } from './filterFields.js';
import { useLocalTable } from './useLocalTable.js';
import { renderWithText } from '../testing/renderWithText.js';

interface Row {
  id: string;
  name: string;
  city: string;
}

const ROWS: Row[] = Array.from({ length: 60 }, (_, i) => ({ id: String(i + 1), name: `Party ${String(i + 1).padStart(2, '0')}`, city: i % 2 ? 'Pune' : 'Surat' }));
const COLUMNS: ColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Name', accessorKey: 'name', meta: { mobile: 'title', sortKey: 'name' } },
  { id: 'city', header: 'City', accessorKey: 'city', meta: { mobile: 'detail' } },
];
const CITY: FilterField = { type: 'select', name: 'city', label: 'City', options: [{ value: 'Pune', label: 'Pune' }, { value: 'Surat', label: 'Surat' }] };
const VIP: FilterField = { type: 'checkbox', name: 'vip', label: 'Important only' };
const base = { columns: COLUMNS, data: ROWS.slice(0, 3), getRowId: (r: Row) => r.id };
const pages = { page: 1, pageSize: 25, total: 60, totalPages: 3, onPageChange: () => {}, onPageSizeChange: () => {} };
const search = { value: '', onChange: () => {}, placeholder: 'Search parties' };

function screenIs(wide: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: wide, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  screenIs(true);
  // Radix Select needs these, and jsdom has none.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => vi.restoreAllMocks());

describe('DataTable settings', () => {
  it('shows only the table when nothing is switched on', () => {
    renderWithText(<DataTable {...base} />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Name' })).toBeNull(); // no sorting without `onSortChange`
  });

  it('shows search, filters and pages when they are given', () => {
    renderWithText(<DataTable {...base} search={search} filters={{ fields: [CITY], values: {}, onApply: () => {} }} pagination={pages} />);
    expect(screen.getByRole('searchbox', { name: 'Search parties' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument();
  });

  it('keeps the pages bar inside the card of the table', () => {
    renderWithText(<DataTable {...base} pagination={pages} />);
    const card = screen.getByRole('navigation', { name: 'Pagination' }).parentElement!;
    expect(card).toContainElement(screen.getByRole('table'));
    expect(card).toHaveClass('rounded-xl', 'border');
  });

  it('hides each one with enabled: false', () => {
    renderWithText(
      <DataTable
        {...base}
        search={{ ...search, enabled: false }}
        filters={{ enabled: false, fields: [CITY], values: { city: 'Pune' }, onApply: () => {} }}
        pagination={{ ...pages, enabled: false }}
      />,
    );
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Filters/ })).toBeNull();
    expect(screen.queryByText('City: Pune')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('keeps search and filters when loading failed', () => {
    renderWithText(<DataTable {...base} search={search} pagination={pages} error={<p>Could not load</p>} />);
    expect(screen.getByText('Could not load')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('opens a row with the keyboard, but not from a control inside it', () => {
    const onRowClick = vi.fn();
    renderWithText(<DataTable {...base} onRowClick={onRowClick} rowActions={(row) => <button type="button">Edit {row.name}</button>} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Edit Party 01' }), { key: 'Enter' });
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByText('Party 01').closest('tr')!, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('ticks the page and one row', async () => {
    function Page() {
      const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
      return <DataTable {...base} selection={{ selectedIds: ids, onSelectedIdsChange: setIds, getRowLabel: (r) => `Select ${r.name}`, isRowSelectable: (r) => r.id !== '3' }} />;
    }
    renderWithText(<Page />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all rows on this page' }));
    expect(screen.getByRole('checkbox', { name: 'Select Party 01' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Select Party 03' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Party 02' }));
    expect(screen.getByText('Party 01').closest('tr')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Party 02').closest('tr')).toHaveAttribute('aria-selected', 'false');
  });

  it('shows ready-made totals under their columns', () => {
    renderWithText(<DataTable {...base} totals={{ label: 'Page total', cells: { city: '3 cities' } }} />);
    const footer = screen.getByText('Page total').closest('tfoot')!;
    expect(within(footer).getByText('3 cities')).toBeInTheDocument();
  });
});

describe.each([
  ['a computer', true],
  ['a phone', false],
])('filters on %s', (_, wide) => {
  beforeEach(() => screenIs(wide));

  it('change nothing until Apply', async () => {
    const onApply = vi.fn();
    renderWithText(<DataTable {...base} filters={{ fields: [CITY, VIP], values: {}, onApply }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Important only' }));
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ city: null, vip: 'true' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('forget what was picked when the panel closes without Apply', async () => {
    const onApply = vi.fn();
    renderWithText(<DataTable {...base} filters={{ fields: [VIP], values: {}, onApply }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Important only' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.getByRole('checkbox', { name: 'Important only' })).not.toBeChecked();
    expect(onApply).not.toHaveBeenCalled();
  });
});

describe('filter tags', () => {
  it('show what is in use, and take one or all off', async () => {
    const onApply = vi.fn();
    renderWithText(<DataTable {...base} filters={{ fields: [CITY, VIP], values: { city: 'Pune', vip: 'true' }, onApply }} />);
    expect(screen.getByRole('button', { name: 'Filters, 2 active' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter City: Pune' }));
    expect(onApply).toHaveBeenLastCalledWith({ city: null });
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onApply).toHaveBeenLastCalledWith({ city: null, vip: null });
  });
});

describe('useLocalTable', () => {
  function Page() {
    const list = useLocalTable(ROWS, {
      searchText: (r) => r.name,
      searchPlaceholder: 'Search parties',
      filterFields: [CITY],
      matches: (r, { city }) => !city || r.city === city,
      compare: { name: (a, b) => a.name.localeCompare(b.name) },
    });
    return <DataTable columns={COLUMNS} getRowId={(r) => r.id} {...list} />;
  }
  const names = () => screen.getAllByText(/^Party/).map((el) => el.textContent);

  it('pages, searches, filters and sorts without a server', async () => {
    renderWithText(<Page />);
    expect(names()).toHaveLength(25);
    expect(screen.getByText('Showing 1–25 of 60 records')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Last page' }));
    expect(names()).toHaveLength(10);

    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.click(screen.getByRole('combobox', { name: 'City' }));
    await userEvent.click(screen.getByRole('option', { name: 'Pune' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByText('Showing 1–25 of 30 records')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox'), 'party 1');
    expect(names()).toEqual(['Party 10', 'Party 12', 'Party 14', 'Party 16', 'Party 18']);

    await userEvent.click(screen.getByRole('button', { name: 'Name' }));
    await userEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(names()[0]).toBe('Party 18');
  });
});
