import type { ColumnDef } from '@tanstack/react-table';
import { Columns3 } from 'lucide-react';

import { Button } from '../components/Button.js';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/DropdownMenu.js';
import { chooserColumns } from '../lib/columnDefs.js';
import { useColumnPrefs } from '../lib/columnPrefs.js';
import { useUiText } from '../text/useUiText.js';

export interface TableColumnChooserProps<T> {
  /** Same id as the table's `tableId`; the table and this chooser share one stored choice. */
  tableId: string;
  columns: ColumnDef<T, unknown>[];
  className?: string;
}

/** "Columns" menu with a checkbox per column. Use it in `FilterBar.actions`, or set `columnChooser` on the table. */
export function TableColumnChooser<T>({ tableId, columns, className }: TableColumnChooserProps<T>) {
  const text = useUiText();
  const { hidden, setHidden, reset } = useColumnPrefs(tableId);
  const items = chooserColumns(columns);
  const hideableCount = items.filter((c) => c.hideable).length;
  if (hideableCount === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className={className}>
          <Columns3 aria-hidden="true" className="h-4 w-4" />
          {text.dataTable.columns}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        {items.map((col) => (
          <DropdownMenuCheckboxItem
            key={col.id}
            checked={col.hideable ? !hidden.includes(col.id) : true}
            disabled={!col.hideable}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(checked) =>
              setHidden(checked ? hidden.filter((id) => id !== col.id) : [...hidden, col.id])
            }
          >
            {col.label}
          </DropdownMenuCheckboxItem>
        ))}
        {hidden.length ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => reset()}>{text.dataTable.columnsReset}</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
