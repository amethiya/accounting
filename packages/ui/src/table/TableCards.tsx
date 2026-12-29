import { flexRender } from '@tanstack/react-table';
import type { Cell, Column, Row } from '@tanstack/react-table';
import { MoreVertical } from 'lucide-react';
import type { ReactNode } from 'react';

import { keepClick, openOnKey } from './rowEvents.js';
import type { DataTableSelection, TableSelectionState } from './tableSelection.js';
import { Button } from '../components/Button.js';
import { Checkbox } from '../components/Checkbox.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../components/DropdownMenu.js';
import { Skeleton } from '../components/Skeleton.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface TableTotals {
  label: ReactNode;
  /** Ready to show, by column id. The table never adds up. */
  cells: Partial<Record<string, ReactNode>>;
}

function columnName<T>(column: Column<T, unknown>): string | null {
  const { meta, header } = column.columnDef;
  return meta?.label ?? (typeof header === 'string' ? header : null);
}

const show = <T,>(cell: Cell<T, unknown>) => flexRender(cell.column.columnDef.cell, cell.getContext());

export function TableLoadingCards({ cards = 8 }: { cards?: number }) {
  return (
    <ul className="flex flex-col gap-2">
      {Array.from({ length: cards }, (_, i) => (
        <li key={i} className="rounded-xl border border-primary-edge bg-surface p-4 shadow-tinted">
          <Skeleton className="mb-2 h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </li>
      ))}
    </ul>
  );
}

interface TableCardProps<T> {
  row: Row<T>;
  selection: TableSelectionState<T> | null;
  selectionLabel: ((row: T) => string) | undefined;
  onOpen: ((row: T) => void) | undefined;
  actions: ((row: T) => ReactNode) | undefined;
  className: string | undefined;
}

/** One row on a phone. Each column's `meta.mobile` says where its value goes. */
function TableCard<T>({ row, selection, selectionLabel, onOpen, actions, className }: TableCardProps<T>) {
  const text = useUiText();
  const cells = row.getVisibleCells();
  const at = (place: string) => cells.filter((cell) => cell.column.columnDef.meta?.mobile === place);
  const title = at('title')[0];
  const subtitle = at('subtitle')[0];
  const details = cells.filter((cell) => ['detail', 'wide'].includes(cell.column.columnDef.meta?.mobile ?? ''));
  const titleValue = title?.getValue();
  const selected = selection?.isSelected(row) ?? false;
  const open = onOpen ? () => onOpen(row.original) : undefined;

  return (
    <li
      {...(open ? { tabIndex: 0, onClick: open, onKeyDown: (event) => openOnKey(event, open) } : {})}
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-primary-edge p-4 shadow-tinted',
        selected ? 'bg-primary-subtle' : 'bg-surface',
        open && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {selection?.canSelect(row) ? (
          <div className="pt-0.5" {...keepClick}>
            <Checkbox aria-label={selectionLabel?.(row.original)} checked={selected} onChange={(e) => selection.toggle(row, e.target.checked)} />
          </div>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="font-medium text-text">{title ? show(title) : null}</div>
          {subtitle ? <div className="text-sm text-text-muted">{show(subtitle)}</div> : null}
        </div>
        {actions ? (
          <div {...keepClick}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={text.dataTable.moreActions(typeof titleValue === 'string' && titleValue ? { title: titleValue } : {})}>
                  <MoreVertical aria-hidden="true" className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{actions(row.original)}</DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      {details.length ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border pt-2 text-sm">
          {details.map((cell) => {
            const { kind, mobile } = cell.column.columnDef.meta ?? {};
            return (
              <div key={cell.id} className={cn('flex min-w-0 flex-col', mobile === 'wide' && 'col-span-2')}>
                <dt className="text-xs text-text-muted">{columnName(cell.column)}</dt>
                <dd className={cn('text-text', (kind === 'money' || kind === 'number') && 'tabular-nums', kind === 'money' && 'font-semibold')}>{show(cell)}</dd>
              </div>
            );
          })}
        </dl>
      ) : null}
    </li>
  );
}

export interface TableCardsProps<T> {
  rows: Row<T>[];
  columns: Column<T, unknown>[];
  selection: TableSelectionState<T> | null;
  selectionConfig: DataTableSelection<T> | undefined;
  onRowClick: ((row: T) => void) | undefined;
  rowActions: ((row: T) => ReactNode) | undefined;
  rowClassName: ((row: T) => string | undefined) | undefined;
  totals: TableTotals | undefined;
}

/** The table on a phone: one card per row, because columns do not fit. */
export function TableCards<T>({ rows, columns, selection, selectionConfig, onRowClick, rowActions, rowClassName, totals }: TableCardsProps<T>) {
  const text = useUiText();
  const sums = totals ? columns.filter((column) => totals.cells[column.id] != null) : [];

  return (
    <div className="flex flex-col gap-2">
      {selection && !selection.none ? (
        <div className="rounded-md border border-border bg-surface-muted px-4 py-2">
          <Checkbox
            label={selectionConfig?.selectAllLabel ?? text.dataTable.selectPage}
            checked={selection.all}
            indeterminate={selection.some}
            onChange={(e) => selection.togglePage(e.target.checked)}
          />
        </div>
      ) : null}
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <TableCard
            key={row.id}
            row={row}
            selection={selection}
            selectionLabel={selectionConfig?.getRowLabel}
            onOpen={onRowClick}
            actions={rowActions}
            className={rowClassName?.(row.original)}
          />
        ))}
      </ul>
      {totals ? (
        <div className="flex flex-col gap-2 rounded-md border border-border-strong bg-surface-muted p-4 text-sm font-semibold text-text">
          <div>{totals.label}</div>
          {sums.length ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {sums.map((column) => (
                <div key={column.id} className="flex flex-col">
                  <dt className="text-xs font-medium text-text-muted">{columnName(column)}</dt>
                  <dd className="tabular-nums">{totals.cells[column.id]}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
