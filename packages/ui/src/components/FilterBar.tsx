import { SlidersHorizontal, X } from 'lucide-react';
import { Children, Fragment, isValidElement, useState } from 'react';
import type { ReactElement, ReactNode, Ref } from 'react';

import { Button } from './Button.js';
import { Popover, PopoverContent, PopoverTrigger } from './Popover.js';
import { SearchInput } from './SearchInput.js';
import { SegmentedControl } from './SegmentedControl.js';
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
  search?: { value: string; onChange: (value: string) => void; placeholder?: string; label?: string; inputRef?: Ref<HTMLInputElement> };
  /**
   * Filter controls. They live behind one Filters button: a panel under it from md, a Sheet below. Each control's
   * `aria-label` is shown above it. A `SegmentedControl` stays in the row, since it switches the list like tabs do.
   */
  children?: ReactNode;
  /** Other controls that stay in the row. */
  quick?: ReactNode;
  chips?: FilterChip[];
  onClearAll?: () => void;
  /** Already formatted by the caller, e.g. "128 invoices". */
  resultCount?: ReactNode;
  /** Export, column chooser trigger and the like. */
  actions?: ReactNode;
  className?: string;
}

/** The filters one by one, whether or not the caller grouped them in fragments. */
function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment ? flatten(child.props.children) : [child],
  );
}

const isSwitch = (child: ReactNode) => isValidElement(child) && child.type === SegmentedControl;

function labelOf(child: ReactNode): string | undefined {
  const props = isValidElement(child) ? (child as ReactElement<{ 'aria-label'?: string; label?: unknown }>).props : undefined;
  // A date range names itself inside its own box.
  return props?.label === undefined ? props?.['aria-label'] : undefined;
}

/** The one filter pattern: search, one Filters button, a removable tag per filter in use, clear all (design system section 10). */
export function FilterBar({
  search,
  children,
  quick,
  chips = [],
  onClearAll,
  resultCount,
  actions,
  className,
}: FilterBarProps) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const [open, setOpen] = useState(false);
  const count = chips.length;
  const controls = flatten(children);
  const switches = controls.filter(isSwitch);
  const fields = controls.filter((child) => !isSwitch(child));

  const searchBox = search ? (
    <SearchInput
      value={search.value}
      onChange={search.onChange}
      placeholder={search.placeholder}
      {...(search.label ? { 'aria-label': search.label } : {})}
      {...(search.inputRef ? { ref: search.inputRef } : {})}
      className="w-full md:w-72"
    />
  ) : null;

  const trigger = (
    <Button
      variant="outline"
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
  );
  const fieldList = fields.map((field, index) => {
    const label = labelOf(field);
    return (
      <div key={index} className="flex min-w-0 flex-col justify-end gap-1.5 [&>*]:w-full">
        {label ? (
          <span aria-hidden="true" className="text-sm font-medium text-text">
            {label}
          </span>
        ) : null}
        {field}
      </div>
    );
  });
  const footer = (
    <>
      {onClearAll ? (
        <Button variant="outline" onClick={onClearAll} disabled={!count}>
          {text.filterBar.clearAll}
        </Button>
      ) : null}
      <Button onClick={() => setOpen(false)}>{text.filterBar.apply}</Button>
    </>
  );

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {searchBox ? <div className="min-w-44 flex-1 md:flex-none">{searchBox}</div> : null}
        {fields.length === 0 ? null : isDesktop ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
            <PopoverContent aria-label={text.filterBar.filters} className="w-auto max-w-[calc(100vw-2rem)] p-4">
              <div className={cn('grid gap-4', fields.length === 1 ? 'w-72' : fields.length < 5 ? 'w-[34rem] grid-cols-2' : 'w-[48rem] max-w-full grid-cols-2 lg:grid-cols-3')}>
                {fieldList}
              </div>
              <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">{footer}</div>
            </PopoverContent>
          </Popover>
        ) : (
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>{trigger}</SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>{text.filterBar.filters}</SheetTitle>
                <SheetDescription className="sr-only">{text.filterBar.filters}</SheetDescription>
              </SheetHeader>
              <SheetBody className="flex flex-col gap-4">{fieldList}</SheetBody>
              <SheetFooter>{footer}</SheetFooter>
            </SheetContent>
          </Sheet>
        )}
        {switches}
        {quick}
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
              className="inline-flex items-center gap-1 rounded-full bg-primary-subtle py-1 pl-3 pr-1.5 text-sm font-medium text-primary"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={text.filterBar.removeFilter}
                className="rounded-full p-1 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {text.filterBar.clearTags}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
