import { CalendarDays, ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { Button } from './Button.js';
import { Calendar } from './Calendar.js';
import { Popover, PopoverContent, PopoverTrigger } from './Popover.js';
import { partsOf } from '../lib/calendarDates.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface DateRangePickerProps {
  from: string | null;
  to: string | null;
  /** Called once per finished choice; both are null when cleared. */
  onChange: (range: { from: string | null; to: string | null }) => void;
  /** What the dates are, e.g. "Invoice date". Shown before the range and read out. */
  label: string;
  className?: string;
  /** Leave the label out of the button, when a form field already shows it above. It is still read out. */
  hideLabel?: boolean;
  id?: string;
  disabled?: boolean;
  'aria-describedby'?: string;
}

/** A start and an end date in one control, picked across two months. */
export function DateRangePicker({ from, to, onChange, label, className, hideLabel = false, id, disabled = false, 'aria-describedby': ariaDescribedby }: DateRangePickerProps) {
  const text = useUiText().calendar;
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
        id={id}
        disabled={disabled}
        aria-label={hideLabel ? `${label}: ${shown}` : undefined}
        aria-describedby={ariaDescribedby}
        className={cn(
          'flex h-10 items-center gap-2 whitespace-nowrap rounded-md border border-border-strong bg-surface px-3 text-base text-text',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
      >
        <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
        {hideLabel ? null : <span className="text-text-muted">{label}:</span>}
        <span className="truncate font-medium tabular-nums">{shown}</span>
        <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-text-muted" />
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="w-auto p-3">
        <Calendar months={2} from={start ?? from ?? to ?? undefined} to={start ? undefined : (to ?? undefined)} onPick={pick} />
        <div className="mt-2 flex min-h-8 items-center justify-between gap-3 border-t border-border pt-2">
          <p aria-live="polite" className="text-sm text-text-muted">
            {start ? text.pickEnd : text.pickStart}
          </p>
          {from || to ? (
            <Button variant="ghost" size="sm" onClick={() => finish({ from: null, to: null })}>
              {text.clear}
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
