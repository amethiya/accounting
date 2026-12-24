import { Check, ChevronDown, X } from 'lucide-react';
import { useId, useState } from 'react';

import { Popover, PopoverAnchor, PopoverContent } from './Popover.js';
import { SearchInput } from './SearchInput.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface MultiSelectOption {
  value: string;
  label: string;
  /** Muted text at the end of the row. */
  hint?: string | undefined;
  /** A second line that explains the choice, or why it cannot be picked. */
  description?: string | undefined;
  /** Cannot be added. One that is already chosen can still be taken out. */
  disabled?: boolean | undefined;
}

export interface MultiSelectProps {
  options: MultiSelectOption[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  /** What the button in the box says, e.g. "Add customer". */
  addLabel: string;
  id?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

const SEARCH_FROM = 8;

export interface RemovableTagProps {
  label: string;
  onRemove: () => void;
  disabled?: boolean;
}

/** One chosen thing, with its own remove button. */
export function RemovableTag({ label, onRemove, disabled = false }: RemovableTagProps) {
  const text = useUiText();
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-subtle py-0.5 pl-2.5 pr-1 text-sm font-medium text-primary">
      <span className="truncate">{label}</span>
      <button
        type="button"
        disabled={disabled}
        aria-label={text.multiSelect.remove({ label })}
        onClick={onRemove}
        className="rounded-full p-0.5 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

/** Several choices in one box. Each one is a tag that can be taken out; the list below adds more and stays open. */
export function MultiSelect({ options, value, onValueChange, addLabel, id, disabled = false, className, ...aria }: MultiSelectProps) {
  const text = useUiText();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const chosen = value.flatMap((v) => options.filter((o) => o.value === v));
  const needle = query.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  const toggle = (v: string) => onValueChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery('');
      }}
    >
      <PopoverAnchor asChild>
        <div
          role="group"
          {...aria}
          className={cn(
            'flex min-h-10 w-full flex-wrap items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2 py-1.5 text-text',
            aria['aria-invalid'] && 'border-danger',
            disabled && 'opacity-50',
            className,
          )}
        >
          {chosen.map((option) => (
            <RemovableTag key={option.value} label={option.label} disabled={disabled} onRemove={() => toggle(option.value)} />
          ))}
          <button
            type="button"
            id={id}
            disabled={disabled}
            aria-describedby={aria['aria-describedby']}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => setOpen(!open)}
            className="flex min-h-7 min-w-32 flex-1 items-center justify-between gap-2 rounded-sm px-1 text-left text-base text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {addLabel}
            <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent className="w-[max(16rem,var(--radix-popover-trigger-width))] max-w-[calc(100vw-1rem)] p-1">
        {options.length >= SEARCH_FROM ? (
          <SearchInput value={query} onChange={setQuery} aria-label={text.search.placeholder} className="p-1" />
        ) : null}
        <ul id={listId} role="listbox" aria-multiselectable="true" aria-label={addLabel} className="max-h-64 overflow-auto">
          {shown.map((option) => {
            const on = value.includes(option.value);
            return (
              <li key={option.value} role="option" aria-selected={on}>
                <button
                  type="button"
                  disabled={option.disabled && !on}
                  onClick={() => toggle(option.value)}
                  className={cn(
                    'flex min-h-9 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left disabled:cursor-not-allowed disabled:text-text-muted text-sm hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    on && 'font-medium text-primary',
                  )}
                >
                  <Check aria-hidden="true" className={cn('h-4 w-4 shrink-0', !on && 'invisible')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.description ? <span className="block text-xs font-normal text-text-muted">{option.description}</span> : null}
                  </span>
                  {option.hint ? <span className="shrink-0 text-xs text-text-subtle">{option.hint}</span> : null}
                </button>
              </li>
            );
          })}
          {shown.length === 0 ? <li className="px-3 py-2 text-sm text-text-muted">{text.combobox.noResults}</li> : null}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
