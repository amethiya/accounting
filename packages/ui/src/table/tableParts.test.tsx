import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DataTable } from './DataTable.js';
import { Table } from './Table.js';
import { TableBody } from './TableBody.js';
import { TableCell } from './TableCell.js';
import { TableColumn } from './TableColumn.js';
import { TableFooter } from './TableFooter.js';
import { TableHeader } from './TableHeader.js';
import { TableRow } from './TableRow.js';

describe('the table parts', () => {
  it('make a report with a named row, a coloured row and totals', () => {
    render(
      <Table maxHeight="none">
        <TableHeader>
          <tr>
            <TableColumn>Account</TableColumn>
            <TableColumn align="right">Amount</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          <TableRow tone="warning">
            <TableCell rowHeader>Cash</TableCell>
            <TableCell kind="money">100.00</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <tr>
            <TableCell rowHeader>Total</TableCell>
            <TableCell kind="money">100.00</TableCell>
          </tr>
        </TableFooter>
      </Table>,
    );
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Account', 'Amount']);
    expect(screen.getByRole('rowheader', { name: 'Cash' }).closest('tr')).toHaveClass('bg-warning-subtle');
    expect(screen.getAllByText('100.00')[0]).toHaveClass('text-right', 'tabular-nums');
  });
});

describe('DataTable', () => {
  it('shows the notice, and says when it is fetching again', () => {
    render(
      <DataTable
        columns={[{ id: 'name', header: 'Name', accessorKey: 'name', meta: { mobile: 'title' } }]}
        data={[{ id: '1', name: 'Acme' }]}
        loading={false}
        refreshing
        notice={<p>Two rows need a look</p>}
        emptyState={null}
        getRowId={(row) => row.id}
      />,
    );
    expect(screen.getByText('Two rows need a look')).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toContainElement(screen.getByText('Acme'));
  });
});
