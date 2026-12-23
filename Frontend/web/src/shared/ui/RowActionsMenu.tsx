import { BREAKPOINTS, Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, useMediaQuery } from '@books/ui';
import { MoreVertical } from 'lucide-react';
import type { ReactNode } from 'react';

export interface RowActionsMenuProps {
  /** Accessible name of the trigger, e.g. "Actions for Mehta Traders". */
  label: string;
  /** `DropdownMenuItem`s. */
  children: ReactNode;
}

/**
 * A `DataTable` row's actions behind one "more" button. Below `md` the table's card layout already puts row actions inside
 * its own menu, so the items are returned bare there.
 */
export function RowActionsMenu({ label, children }: RowActionsMenuProps) {
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  if (!isDesktop) return <>{children}</>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label}>
          <MoreVertical aria-hidden="true" className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
