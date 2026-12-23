import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { FilterControl } from './FilterControl.js';
import { fieldNames, fieldsFor, toApply } from './filterFields.js';
import type { FilterFields, FilterValues } from './filterFields.js';
import { Button } from '../components/Button.js';
import { Popover, PopoverContent, PopoverTrigger } from '../components/Popover.js';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '../components/Sheet.js';
import { cn } from '../lib/cn.js';
import { BREAKPOINTS, useMediaQuery } from '../lib/useMediaQuery.js';
import { useUiText } from '../text/useUiText.js';

export interface TableFilterProps {
  fields: FilterFields;
  /** The filters in use now. */
  values: FilterValues;
  /** Called once, by the Apply button, with every filter in the panel; `null` means not in use. */
  onApply: (values: Record<string, string | null>) => void;
  /** Shown on the button. */
  count: number;
}

function widthClass(fields: number): string {
  if (fields <= 1) return 'w-72';
  return fields < 5 ? 'w-[34rem] grid-cols-2' : 'w-[48rem] max-w-full grid-cols-2 lg:grid-cols-3';
}

/**
 * The Filters button. It opens a panel (a sheet on a phone) with one control per field. Nothing changes in the
 * table until Apply; closing the panel any other way forgets what was picked.
 */
export function TableFilter({ fields, values, onApply, count }: TableFilterProps) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<FilterValues>({});

  function changeOpen(next: boolean) {
    if (next) setPicked(values);
    setOpen(next);
  }

  function pick(changes: Record<string, string | null>) {
    setPicked((now) => ({ ...now, ...Object.fromEntries(Object.entries(changes).map(([name, value]) => [name, value ?? undefined])) }));
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    // The panel lives inside a page that may itself be a form.
    event.stopPropagation();
    onApply(toApply(fields, picked, values));
    setOpen(false);
  }

  const shown = fieldsFor(fields, picked);
  const controls = shown.map((field) => <FilterControl key={fieldNames(field)[0]} field={field} picked={picked} onPick={pick} />);
  const buttons = (
    <>
      <Button type="button" variant="outline" onClick={() => setPicked({})} disabled={!shown.flatMap(fieldNames).some((name) => picked[name])}>
        {text.filterBar.clearAll}
      </Button>
      <Button type="submit">{text.filterBar.apply}</Button>
    </>
  );
  const trigger = (
    <Button type="button" variant="outline" aria-label={count ? text.filterBar.activeFilters({ count }) : text.filterBar.filters}>
      <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
      {text.filterBar.filters}
      {count ? (
        <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
          {count}
        </span>
      ) : null}
    </Button>
  );

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent aria-label={text.filterBar.filters} className="w-auto max-w-[calc(100vw-2rem)] p-4">
          <form onSubmit={apply}>
            <div className={cn('grid gap-4', widthClass(shown.length))}>{controls}</div>
            <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">{buttons}</div>
          </form>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent>
        <form onSubmit={apply} className="flex min-h-0 flex-1 flex-col">
          <SheetHeader>
            <SheetTitle>{text.filterBar.filters}</SheetTitle>
            <SheetDescription className="sr-only">{text.filterBar.filters}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-4">{controls}</SheetBody>
          <SheetFooter>{buttons}</SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
