import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { isoOf, partsOf, shiftDays, shiftMonths, todayIsoLocal } from '../lib/calendarDates.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface CalendarProps {
  /** The chosen day, or the first day of a range (`YYYY-MM-DD`). */
  from?: string | undefined;
  /** The last day of a range. Leave out to pick a single day. */
  to?: string | undefined;
  onPick: (iso: string) => void;
  min?: string | undefined;
  max?: string | undefined;
  autoFocus?: boolean;
  /** Two months side by side, for choosing a range. Phones show one. */
  months?: 1 | 2;
}

const MONTH: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'short' };
const FULL_DAY: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

/** Where each key moves the focused day. */
const MOVES: Record<string, (iso: string) => string> = {
  ArrowLeft: (iso) => shiftDays(iso, -1),
  ArrowRight: (iso) => shiftDays(iso, 1),
  ArrowUp: (iso) => shiftDays(iso, -7),
  ArrowDown: (iso) => shiftDays(iso, 7),
  PageUp: (iso) => shiftMonths(iso, -1),
  PageDown: (iso) => shiftMonths(iso, 1),
};

const monthOf = (iso: string) => {
  const p = partsOf(iso);
  return p ? p.year * 12 + p.month : 1970 * 12;
};

/** One or two months of days. Arrow keys move by day and week, Page Up and Page Down by month. */
export function Calendar({ from, to, onPick, min, max, autoFocus = false, months = 1 }: CalendarProps) {
  const text = useUiText().calendar;
  const today = todayIsoLocal();
  const [active, setActive] = useState(() => (from && partsOf(from) ? from : today));
  /** The first month on show, counted from year 0. */
  const [view, setView] = useState(() => monthOf(active) - (months === 2 && !from ? 1 : 0));
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(autoFocus);

  // A new range from outside (a shortcut) brings its first month into view.
  useEffect(() => {
    if (from && partsOf(from)) setActive(from);
  }, [from]);

  // Moving out of the months on show brings the next one in.
  useEffect(() => {
    const month = monthOf(active);
    setView((first) => (month < first ? month : month >= first + months ? month - months + 1 : first));
  }, [active, months]);

  useEffect(() => {
    if (!moveFocus.current) return;
    const day = grid.current?.querySelector<HTMLButtonElement>(`[data-day="${active}"]`);
    if (!day) return;
    moveFocus.current = false;
    day.focus();
  }, [active, view]);

  const fmt = (options: Intl.DateTimeFormatOptions, date: Date) => new Intl.DateTimeFormat(text.locale, options).format(date);
  const closed = (iso: string) => Boolean((min && iso < min) || (max && iso > max));

  function onKeyDown(event: KeyboardEvent) {
    const next = MOVES[event.key]?.(active);
    if (!next) return;
    event.preventDefault();
    moveFocus.current = true;
    setActive(next);
  }

  const step = 'flex h-8 w-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  function turn(by: 1 | -1) {
    setView(view + by);
    setActive(shiftMonths(active, by));
  }

  return (
    <div ref={grid} className="flex gap-6">
      {Array.from({ length: months }, (_, index) => {
        const year = Math.floor((view + index) / 12);
        const month = (view + index) % 12;
        const lead = (new Date(year, month, 1).getDay() + 6) % 7;
        const count = new Date(year, month + 1, 0).getDate();
        const last = index === months - 1;
        return (
          <div key={index} className={cn('w-64', index > 0 && 'hidden sm:block')}>
            <div className="flex items-center justify-between pb-2">
              <button type="button" className={cn(step, index > 0 && 'invisible')} aria-label={text.previousMonth} onClick={() => turn(-1)}>
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <span aria-live="polite" className="text-base font-semibold text-text">
                {fmt(MONTH, new Date(year, month, 1))}
              </span>
              <button type="button" className={cn(step, !last && 'sm:invisible')} aria-label={text.nextMonth} onClick={() => turn(1)}>
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <div role="group" onKeyDown={onKeyDown} className="grid grid-cols-7 gap-y-0.5 text-center text-sm tabular-nums">
              {Array.from({ length: 7 }, (__, i) => (
                <span key={i} aria-hidden="true" className="py-1 text-xs font-medium text-text-subtle">
                  {fmt(WEEKDAY, new Date(2024, 0, 1 + i)).slice(0, 3)}
                </span>
              ))}
              {Array.from({ length: lead }, (__, i) => (
                <span key={`lead-${i}`} />
              ))}
              {Array.from({ length: count }, (__, i) => {
                const iso = isoOf(year, month, i + 1);
                const edge = iso === from || iso === to;
                const inside = Boolean(from && to && iso > from && iso < to);
                return (
                  <button
                    key={iso}
                    type="button"
                    data-day={iso}
                    tabIndex={iso === active ? 0 : -1}
                    disabled={closed(iso)}
                    aria-pressed={edge || inside}
                    aria-current={iso === today ? 'date' : undefined}
                    aria-label={fmt(FULL_DAY, new Date(year, month, i + 1))}
                    onClick={() => onPick(iso)}
                    className={cn(
                      'h-8 focus-visible:relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
                      edge ? 'rounded-md bg-primary font-semibold text-primary-foreground' : inside ? 'bg-primary-subtle text-primary' : 'rounded-md hover:bg-surface-muted',
                      iso === today && !edge && 'font-semibold text-primary',
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
