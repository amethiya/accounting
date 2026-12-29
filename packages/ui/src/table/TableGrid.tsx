import { flexRender } from '@tanstack/react-table';
import type { Column, HeaderGroup, Row } from '@tanstack/react-table';
import type { ReactNode } from 'react';

import type { TablePaginationConfig } from './Pagination.js';
import { keepClick } from './rowEvents.js';
import type { SortState } from './sorting.js';
import { Table } from './Table.js';
import { TableBody, TableLoadingRows, TableMessageRow } from './TableBody.js';
import type { TableCardsProps } from './TableCards.js';
import { TableCell } from './TableCell.js';
import { TableColumn } from './TableColumn.js';
import type { StickyColumn } from './tableContext.js';
import { TableFooter } from './TableFooter.js';
import { TableHeader } from './TableHeader.js';
import { TableRow } from './TableRow.js';
import { Checkbox } from '../components/Checkbox.js';
import { cn } from '../lib/cn.js';
import type { Density } from '../lib/density.js';
import { useUiText } from '../text/useUiText.js';

const TICK_COLUMN = 'w-10 min-w-10 max-w-10';

export interface TableGridProps<T> extends TableCardsProps<T> {
  headerGroups: HeaderGroup<T>[];
  loading: boolean;
  /** Shown in place of the rows when there are none. */
  empty: ReactNode;
  sort: SortState | null | undefined;
  onSortChange: ((sort: SortState | null) => void) | undefined;
  stickyFirstColumn: boolean;
  maxHeight: string | undefined;
  density: Density | undefined;
  pagination: TablePaginationConfig | undefined;
}

/** The table on a computer: `DataTable`'s columns and rows laid out with the table parts. */
export function TableGrid<T>({
  headerGroups,
  rows,
  columns,
  loading,
  empty,
  sort,
  onSortChange,
  selection,
  selectionConfig,
  onRowClick,
  rowActions,
  rowClassName,
  totals,
  stickyFirstColumn,
  maxHeight,
  density,
  pagination,
}: TableGridProps<T>) {
  const text = useUiText();
  const width = columns.length + (selection ? 1 : 0) + (rowActions ? 1 : 0);
  /** The first column stays put on a sideways scroll, and so does the tick box before it. */
  const stickyTick: StickyColumn | undefined = stickyFirstColumn ? 'first' : undefined;
  const stickyAt = (index: number): StickyColumn | undefined => (stickyFirstColumn && index === 0 ? (selection ? 'second' : 'first') : undefined);

  return (
    <Table maxHeight={maxHeight} density={density} pagination={pagination}>
      <TableHeader>
        {headerGroups.map((group) => (
          <tr key={group.id}>
            {selection ? (
              <TableColumn sticky={stickyTick} className={TICK_COLUMN}>
                <Checkbox
                  aria-label={selectionConfig?.selectAllLabel ?? text.dataTable.selectPage}
                  checked={selection.all}
                  indeterminate={selection.some}
                  disabled={selection.none}
                  onChange={(e) => selection.togglePage(e.target.checked)}
                />
              </TableColumn>
            ) : null}
            {group.headers.map((header, index) => {
              const { meta, header: title } = header.column.columnDef;
              return (
                <TableColumn
                  key={header.id}
                  kind={meta?.kind}
                  align={meta?.align}
                  sortKey={meta?.sortKey}
                  sort={sort}
                  onSortChange={onSortChange}
                  sticky={stickyAt(index)}
                >
                  {flexRender(title, header.getContext())}
                </TableColumn>
              );
            })}
            {rowActions ? (
              <TableColumn className="w-10 px-2">
                <span className="sr-only">{text.dataTable.actions}</span>
              </TableColumn>
            ) : null}
          </tr>
        ))}
      </TableHeader>

      <TableBody>
        {loading ? <TableLoadingRows columns={width} /> : null}
        {!loading && rows.length === 0 ? <TableMessageRow columns={width}>{empty}</TableMessageRow> : null}
        {loading
          ? null
          : rows.map((row) => (
              <GridRow
                key={row.id}
                row={row}
                selection={selection}
                selectionConfig={selectionConfig}
                onRowClick={onRowClick}
                rowActions={rowActions}
                rowClassName={rowClassName}
                stickyTick={stickyTick}
                stickyAt={stickyAt}
              />
            ))}
      </TableBody>

      {totals ? (
        <TableFooter>
          <tr>
            {selection ? <TableCell sticky={stickyTick} className={cn(stickyTick && 'z-20')} /> : null}
            {columns.map((column: Column<T, unknown>, index) => (
              <TableCell
                key={column.id}
                kind={column.columnDef.meta?.kind}
                align={column.columnDef.meta?.align}
                sticky={stickyAt(index)}
                className={cn(stickyAt(index) && 'z-20')}
              >
                {totals.cells[column.id] ?? (index === 0 ? totals.label : null)}
              </TableCell>
            ))}
            {rowActions ? <TableCell /> : null}
          </tr>
        </TableFooter>
      ) : null}
    </Table>
  );
}

type GridRowProps<T> = Pick<TableGridProps<T>, 'selection' | 'selectionConfig' | 'onRowClick' | 'rowActions' | 'rowClassName'> & {
  row: Row<T>;
  stickyTick: StickyColumn | undefined;
  stickyAt: (index: number) => StickyColumn | undefined;
};

function GridRow<T>({ row, selection, selectionConfig, onRowClick, rowActions, rowClassName, stickyTick, stickyAt }: GridRowProps<T>) {
  return (
    <TableRow
      onOpen={onRowClick ? () => onRowClick(row.original) : undefined}
      selected={selection?.isSelected(row)}
      className={rowClassName?.(row.original)}
    >
      {selection ? (
        <TableCell sticky={stickyTick} className={TICK_COLUMN} {...keepClick}>
          {selection.canSelect(row) ? (
            <Checkbox
              aria-label={selectionConfig?.getRowLabel(row.original)}
              checked={selection.isSelected(row)}
              onChange={(e) => selection.toggle(row, e.target.checked)}
            />
          ) : null}
        </TableCell>
      ) : null}
      {row.getVisibleCells().map((cell, index) => (
        <TableCell
          key={cell.id}
          kind={cell.column.columnDef.meta?.kind}
          align={cell.column.columnDef.meta?.align}
          sticky={stickyAt(index)}
          // A row that opens something shows it: its name has the look of a link.
          className={cn(
            onRowClick && index === 0 && (cell.column.columnDef.meta?.kind ?? 'text') === 'text' && 'font-semibold text-primary [&_.text-text]:text-primary',
            cell.column.columnDef.meta?.kind === 'money' && 'font-semibold',
          )}
        >
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>
      ))}
      {rowActions ? (
        <TableCell align="right" className="px-2" {...keepClick}>
          {rowActions(row.original)}
        </TableCell>
      ) : null}
    </TableRow>
  );
}
