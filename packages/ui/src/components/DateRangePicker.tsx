import { CalendarDays, ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { Calendar } from './Calendar.js';
import { Popover, PopoverContent, PopoverTrigger } from './Popover.js';
import { RANGE_PRESET_ORDER, partsOf, rangePreset, todayIsoLocal } from '../lib/calendarDates.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface DateRangePickerProps {
  from: string | null;
  to: string | null;
  /** Called once per finished choice; both are null when cleared. */
  onChange: (range: { from: string | null; to: string | null }) => void;
  /** What the dates are, e.g. "Invoice date". Shown before the range and read out. */
  label: string;
  /** The financial year's first month (1-12). */
  startMonth?: number;
  className?: string;
}

/** Two dates in one control: shortcuts on the left, a calendar on the right. */
export function DateRangePicker({ from, to, onChange, label, startMonth = 4, className }: DateRangePickerProps) {
  const text = useUiText().calendar;
  const today = todayIsoLocal();
  const [open, setOpen] = useState(false);
  /** The first day clicked, until the second one finishes the range. */
  const [start, setStart] = useState<string | null>(null);

  const show = (iso: string) => {
    const p = partsOf(iso);
    return p ? new Intl.DateTimeFormat(text.locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(p.year, p.month, p.day)) : iso;
  };
  const shown = from && to ? (from === to ? show(from) : text.range({ from: show(from), to: show(to) })) : from ? text.since({ date: show(from) }) : to ? text.until({ date: show(to) }) : text.anyDate;

  function finish(range: { from: string | null; to: string | null }) {
    setStart(null);
    setOpen(false);
    onChange(range);
  }
  function pick(iso: string) {
    if (!start) setStart(iso);
    else finish(iso < start ? { from: iso, to: start } : { from: start, to: iso });
  }

  const item = 'rounded-md px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setStart(null);
      }}
    >
      <PopoverTrigger
        type="button"
        className={cn(
          'flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-border-strong bg-surface px-3 text-base text-text',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          className,
        )}
      >
        <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
        <span className="text-text-muted">{label}:</span>
        <span className="truncate font-medium tabular-nums">{shown}</span>
        <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-text-muted" />
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="flex w-auto flex-col gap-3 p-3 sm:flex-row">
        <div className="grid grid-cols-2 content-start gap-1 sm:w-40 sm:grid-cols-1">
          {RANGE_PRESET_ORDER.map((preset) => {
            const range = rangePreset(preset, today, startMonth);
            const on = !start && range.from === from && range.to === to;
            return (
              <button key={preset} type="button" aria-pressed={on} onClick={() => finish(range)} className={cn(item, on ? 'bg-primary-subtle font-semibold text-primary' : 'hover:bg-surface-muted')}>
                {text.presets[preset]}
              </button>
            );
          })}
          {from || to ? (
            <button type="button" onClick={() => finish({ from: null, to: null })} className={cn(item, 'font-medium text-text-muted hover:bg-surface-muted')}>
              {text.clear}
            </button>
          ) : null}
        </div>
        <div>
          <Calendar from={start ?? from ?? to ?? undefined} to={start ? undefined : (to ?? undefined)} onPick={pick} />
          <p aria-live="polite" className="pt-2 text-xs text-text-muted">
            {start ? text.pickEnd : text.pickStart}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
