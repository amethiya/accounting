import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Check, ChevronsUpDown, Loader2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { cn } from '../lib/cn.js';
import { POPUP_MOTION } from '../lib/motionClasses.js';
import { useUiText } from '../text/useUiText.js';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Secondary text shown muted at the end of the row (e.g. a ledger's group). Not searched client-side. */
  hint?: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  /** Switches the combobox to server search mode: the caller filters `options` and debounces. */
  onSearchChange?: (search: string) => void;
  loading?: boolean;
  emptyText?: string;
  clearable?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Extra classes for the text input itself (e.g. a denser height inside a data-entry grid). */
  inputClassName?: string;
  /** Open the list when the input gets focus. Default true; a grid turns it off so Tab does not pop lists. */
  openOnFocus?: boolean;
  /**
   * Keyboard-first entry: Enter or Tab picks the highlighted option, or, when typed text matches
   * the first option, that one. Off by default so a form's Enter still submits.
   */
  autoSelect?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
}

/**
 * A combobox following the WAI-ARIA 1.2 combobox pattern: a text input with
 * role="combobox" paired with a listbox, built on Radix Popover for
 * positioning only (we own all keyboard and focus behaviour ourselves).
 */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder: placeholderProp,
  onSearchChange,
  loading = false,
  emptyText: emptyTextProp,
  clearable = false,
  disabled = false,
  id,
  className,
  inputClassName,
  openOnFocus = true,
  autoSelect = false,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedby,
  'aria-required': ariaRequired,
}: ComboboxProps) {
  const text = useUiText();
  const placeholder = placeholderProp ?? text.combobox.placeholder;
  const emptyText = emptyTextProp ?? text.combobox.noResults;
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const listboxId = `${baseId}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  );

  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState(selectedOption?.label ?? '');
  const [activeIndex, setActiveIndex] = useState(-1);

  // Keep the displayed text in sync with the selection when it changes from
  // outside (e.g. loading an existing record into an edit form).
  useEffect(() => {
    if (!open) setInputValue(selectedOption?.label ?? '');
  }, [selectedOption, open]);

  const isServerSearch = Boolean(onSearchChange);
  const filteredOptions = useMemo(() => {
    if (isServerSearch) return options;
    const q = inputValue.trim().toLowerCase();
    // The chosen option's own name is not a search: reopening the list offers every option again.
    if (!q || inputValue === selectedOption?.label) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, inputValue, isServerSearch, selectedOption]);

  const activeOptionId =
    activeIndex >= 0 && activeIndex < filteredOptions.length
      ? `${listboxId}-option-${activeIndex}`
      : undefined;

  function openList() {
    if (disabled) return;
    setOpen(true);
  }

  function commitSelection(option: ComboboxOption) {
    if (option.disabled) return;
    onValueChange(option.value);
    setInputValue(option.label);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function handleInputChange(next: string) {
    setInputValue(next);
    setActiveIndex(-1);
    openList();
    onSearchChange?.(next);
  }

  function handleClear() {
    onValueChange(null);
    setInputValue('');
    onSearchChange?.('');
    inputRef.current?.focus();
  }

  /** The option `autoSelect` would pick: the highlighted one, else the first when it matches what was typed. */
  function autoSelectTarget(): ComboboxOption | null {
    if (!open || loading) return null;
    const active = filteredOptions[activeIndex];
    if (active && !active.disabled) return active;
    const q = inputValue.trim().toLowerCase();
    if (!q) return null;
    const usable = filteredOptions.filter((o) => !o.disabled && o.label.toLowerCase().includes(q));
    // Best match first: exactly what was typed, then a name that starts with it, then any that contains it.
    return (
      usable.find((o) => o.label.toLowerCase() === q) ??
      usable.find((o) => o.label.toLowerCase().startsWith(q)) ??
      usable[0] ??
      null
    );
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (autoSelect && (event.key === 'Enter' || event.key === 'Tab')) {
      const target = autoSelectTarget();
      if (target) {
        if (event.key === 'Enter') event.preventDefault();
        commitSelection(target);
        return;
      }
    }
    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (!open) {
          openList();
          setActiveIndex(0);
          return;
        }
        setActiveIndex((i) => Math.min(i + 1, filteredOptions.length - 1));
        return;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!open) {
          openList();
          setActiveIndex(filteredOptions.length - 1);
          return;
        }
        setActiveIndex((i) => Math.max(i - 1, 0));
        return;
      }
      case 'Enter': {
        if (open && activeIndex >= 0 && filteredOptions[activeIndex]) {
          event.preventDefault();
          commitSelection(filteredOptions[activeIndex]);
        }
        return;
      }
      case 'Escape': {
        if (open) {
          event.preventDefault();
          setOpen(false);
          setInputValue(selectedOption?.label ?? '');
          setActiveIndex(-1);
        }
        return;
      }
      case 'Tab': {
        setOpen(false);
        return;
      }
      default:
    }
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <div ref={anchorRef} className={cn('relative', className)}>
          <input
            ref={inputRef}
            id={baseId}
            role="combobox"
            type="text"
            autoComplete="off"
            disabled={disabled}
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-activedescendant={activeOptionId}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedby}
            aria-required={ariaRequired}
            value={inputValue}
            placeholder={placeholder}
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={openOnFocus ? openList : undefined}
            onClick={openList}
            onKeyDown={handleKeyDown}
            className={cn(
              'flex h-10 w-full rounded-md border border-border-strong bg-surface py-2 pl-3 text-base text-text',
              clearable && value ? 'pr-16' : 'pr-9',
              'placeholder:text-text-subtle',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              'aria-invalid:border-danger',
              'disabled:cursor-not-allowed disabled:opacity-50',
              inputClassName,
            )}
          />
          <div className="absolute inset-y-0 right-2 flex items-center gap-1">
            {clearable && value ? (
              <button
                type="button"
                aria-label={text.combobox.clearSelection}
                onClick={handleClear}
                className="rounded-sm p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {loading ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-text-muted" />
            ) : (
              <ChevronsUpDown aria-hidden="true" className="h-4 w-4 text-text-muted" />
            )}
          </div>
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          // The input sits outside the popup, so without this the click that opens the list also closes it.
          onInteractOutside={(e) => {
            if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
          className={cn(
            'z-50 max-h-64 w-[var(--radix-popover-trigger-width)] overflow-auto rounded-md border border-border bg-surface-elevated p-1 text-text shadow-md',
            POPUP_MOTION,
          )}
        >
          <ul id={listboxId} role="listbox" aria-label={ariaLabel ?? placeholder}>
            {loading ? (
              <li className="px-3 py-2 text-sm text-text-muted">{text.combobox.loading}</li>
            ) : filteredOptions.length === 0 ? (
              <li className="px-3 py-2 text-sm text-text-muted">{emptyText}</li>
            ) : (
              filteredOptions.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={option.value === value}
                  aria-disabled={option.disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commitSelection(option)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'relative flex h-9 cursor-pointer select-none items-center rounded-sm px-8 text-sm',
                    index === activeIndex && 'bg-surface-muted',
                    option.disabled && 'pointer-events-none opacity-50',
                  )}
                >
                  {option.value === value ? (
                    <Check aria-hidden="true" className="absolute left-2 h-4 w-4 text-primary" />
                  ) : null}
                  <span className="truncate">{option.label}</span>
                  {option.hint ? <span className="ml-auto shrink-0 pl-3 text-xs text-text-subtle">{option.hint}</span> : null}
                </li>
              ))
            )}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
