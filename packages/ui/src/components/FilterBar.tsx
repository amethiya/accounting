import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from './Button.js';
import { SearchInput } from './SearchInput.js';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './Sheet.js';
import { cn } from '../lib/cn.js';
import { BREAKPOINTS, useMediaQuery } from '../lib/useMediaQuery.js';
import { useUiText } from '../text/useUiText.js';

export interface FilterChip {
  key: string;
  label: ReactNode;
  onRemove: () => void;
}

export interface FilterBarProps {
  search?: { value: string; onChange: (value: string) => void; placeholder?: string };
  /** Filter controls. At md and above they sit in the row; below md they live in a Sheet. */
  children?: ReactNode;
  chips?: FilterChip[];
  onClearAll?: () => void;
  /** Already formatted by the caller, e.g. "128 invoices". */
  resultCount?: ReactNode;
  /** Export, column chooser trigger and the like. */
  actions?: ReactNode;
  className?: string;
}

/** The one filter pattern: search, filters, removable chips, clear all, result count (design system section 10). */
export function FilterBar({
  search,
  children,
  chips = [],
  onClearAll,
  resultCount,
  actions,
  className,
}: FilterBarProps) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const [sheetOpen, setSheetOpen] = useState(false);
  const count = chips.length;

  const searchBox = search ? (
    <SearchInput
      value={search.value}
      onChange={search.onChange}
      placeholder={search.placeholder}
      className="w-full md:w-72"
    />
  ) : null;

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {searchBox ? <div className="min-w-0 flex-1 md:flex-none">{searchBox}</div> : null}
        {isDesktop ? (
          children
        ) : children ? (
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                className="relative"
                aria-label={count ? text.filterBar.activeFilters({ count }) : text.filterBar.filters}
              >
                <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
                {text.filterBar.filters}
                {count ? (
                  <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
                    {count}
                  </span>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>{text.filterBar.filters}</SheetTitle>
                <SheetDescription className="sr-only">{text.filterBar.filters}</SheetDescription>
              </SheetHeader>
              <SheetBody className="flex flex-col gap-4">{children}</SheetBody>
              <SheetFooter>
                {onClearAll ? (
                  <Button variant="outline" onClick={onClearAll} disabled={!count}>
                    {text.filterBar.clearAll}
                  </Button>
                ) : null}
                <Button onClick={() => setSheetOpen(false)}>{text.filterBar.apply}</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        ) : null}
        {resultCount || actions ? (
          <div className="ml-auto flex items-center gap-3">
            {resultCount ? (
              <span className="whitespace-nowrap text-sm text-text-muted" aria-live="polite">
                {resultCount}
              </span>
            ) : null}
            {actions}
          </div>
        ) : null}
      </div>
      {count ? (
        <ul className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <li
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-md bg-primary-subtle py-1 pl-2.5 pr-1 text-sm font-medium text-primary"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={text.filterBar.removeFilter}
                className="rounded-sm p-1 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {onClearAll ? (
            <li>
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-sm px-2 py-1 text-sm font-medium text-text-muted underline-offset-2 hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {text.filterBar.clearAll}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
