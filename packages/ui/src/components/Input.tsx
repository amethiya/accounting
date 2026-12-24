import { CalendarDays } from 'lucide-react';
import { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

import { Calendar } from './Calendar.js';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from './Popover.js';
import { browserIsDayFirst, dayFirst, todayIsoLocal } from '../lib/calendarDates.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export const INPUT_CLASSES =
  'flex h-10 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text ' +
  'placeholder:text-text-subtle ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ' +
  'aria-invalid:border-danger ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, type = 'text', ...props }, ref) =>
  type === 'date' ? (
    <DateInput ref={ref} className={className} {...props} />
  ) : (
    <input ref={ref} type={type} className={cn(INPUT_CLASSES, className)} {...props} />
  ),
);
Input.displayName = 'Input';

/**
 * A date field: still a real `<input type="date">`, so typing, forms and `onChange` work as before, with the app's own
 * calendar in place of the browser's. A picked day is written to the input as if it had been typed.
 *
 * The browser draws the date in its own language's order, so 3 April shows as 04/03 on an American one. There the field
 * shows its own day-first text over the browser's, and while someone types, the day-first date sits just under the field.
 */
const DateInput = forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => {
  const text = useUiText().calendar;
  const input = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [ownText] = useState(() => !browserIsDayFirst());
  const [shown, setShown] = useState('');
  const [typing, setTyping] = useState(false);

  // After every render, because a form may set the value on the element itself. The same text twice does not render again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (ownText) setShown(dayFirst(input.current?.value ?? ''));
     
  });

  function write(iso: string) {
    const el = input.current;
    if (el) {
      // React listens for the native event; setting through the prototype keeps its value tracker honest.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, iso);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setOpen(false);
  }

  const min = props.min === undefined ? undefined : String(props.min);
  const max = props.max === undefined ? undefined : String(props.max);
  const today = todayIsoLocal();
  const action = 'rounded-sm px-2 py-1 text-sm font-medium text-primary hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className={cn('relative h-10 w-full text-base', className)}>
          <input
            ref={(el) => {
              input.current = el;
              if (typeof ref === 'function') ref(el);
              else if (ref) ref.current = el;
            }}
            type="date"
            {...props}
            className={cn(INPUT_CLASSES, 'h-full pr-9 text-[length:inherit] tabular-nums [&::-webkit-calendar-picker-indicator]:hidden', ownText && !typing && 'text-transparent')}
            onChange={(e) => {
              props.onChange?.(e);
              if (ownText) setShown(dayFirst(e.target.value));
            }}
            onFocus={(e) => {
              setTyping(true);
              props.onFocus?.(e);
            }}
            onBlur={(e) => {
              setTyping(false);
              props.onBlur?.(e);
            }}
          />
          {ownText && !typing ? (
            <span
              aria-hidden="true"
              data-date-text
              className={cn('pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 tabular-nums', shown ? 'text-text' : 'text-text-subtle', props.disabled && 'opacity-50')}
            >
              {shown || text.dayFirst}
            </span>
          ) : null}
          {ownText && typing && shown ? (
            <span aria-hidden="true" className="pointer-events-none absolute left-0 top-full z-20 mt-1 rounded-md border border-border bg-surface px-2 py-0.5 text-sm tabular-nums text-text shadow-card">
              {shown}
            </span>
          ) : null}
          <PopoverTrigger
            type="button"
            disabled={props.disabled || props.readOnly}
            aria-label={text.open}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-md text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <CalendarDays aria-hidden="true" className="h-4 w-4" />
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent className="w-auto p-3" aria-label={text.open} onOpenAutoFocus={(e) => e.preventDefault()}>
        <Calendar from={input.current?.value || undefined} onPick={write} min={min} max={max} autoFocus />
        <div className="mt-2 flex justify-between border-t border-border pt-2">
          <button type="button" className={action} disabled={Boolean((min && today < min) || (max && today > max))} onClick={() => write(today)}>
            {text.today}
          </button>
          {props.required ? null : (
            <button type="button" className={action} onClick={() => write('')}>
              {text.clear}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
});
DateInput.displayName = 'DateInput';
