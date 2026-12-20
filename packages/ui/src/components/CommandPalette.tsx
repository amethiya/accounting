import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowLeft, CornerDownLeft, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { Kbd } from './Kbd.js';
import { cn } from '../lib/cn.js';
import { DIALOG_MOTION, OVERLAY_MOTION } from '../lib/motionClasses.js';
import { useUiText } from '../text/useUiText.js';

/** Key-cap glyphs are universal symbols, not translatable copy. */
const KEY_ESC = 'Esc';
const KEY_SHIFT = '⇧';

export interface CommandItem {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  /** Chips shown on the right (status, kind). */
  meta?: ReactNode;
  /** A muted line under the description, e.g. "Also called: stock listing". */
  hint?: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
  /** Shows the secondary row button (and Shift+Enter works) for this row. */
  canSecondary?: boolean;
}

export interface CommandGroup {
  id: string;
  label: ReactNode;
  items: CommandItem[];
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  groups: CommandGroup[];
  onSelect: (itemId: string) => void;
  onSecondary?: (itemId: string) => void;
  secondaryLabel?: string;
  header?: ReactNode;
  footer?: ReactNode;
  /** Shown instead of the list when `groups` has no items. */
  empty?: ReactNode;
  /** Replaces the input and list (an inline detail view). `onBack` returns to the list; Esc then goes back too. */
  detail?: ReactNode;
  onBack?: (() => void) | undefined;
  backLabel?: string;
  placeholder: string;
  ariaLabel: string;
  /** Visually hidden description for the dialog. */
  description?: string;
  /** Called when focus would return after closing; `preventDefault()` to move it elsewhere. */
  onCloseAutoFocus?: ((event: Event) => void) | undefined;
}

/**
 * Presentational command palette (T-4104 D1): a top-anchored dialog with a combobox input and a
 * grouped listbox. Router- and i18n-free; the portal supplies text, groups and handlers.
 * Keys: Up/Down (wraps), Home/End, Enter select, Shift+Enter secondary, Esc close.
 */
export function CommandPalette({
  open,
  onOpenChange,
  query,
  onQueryChange,
  groups,
  onSelect,
  onSecondary,
  secondaryLabel,
  header,
  footer,
  empty,
  detail,
  onBack,
  backLabel,
  placeholder,
  ariaLabel,
  description,
  onCloseAutoFocus,
}: CommandPaletteProps) {
  const text = useUiText();
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = useCallback((id: string) => `${uid}-opt-${id}`, [uid]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the active row valid: first enabled row whenever the set of rows changes.
  // Compared by signature so a new-but-identical `groups` array does not reset the user's position.
  const lastSignature = useRef<string | undefined>(undefined);
  useEffect(() => {
    const signature = flat.map((i) => i.id).join('|');
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    setActiveId(flat.find((i) => !i.disabled)?.id);
  }, [flat]);

  useEffect(() => {
    if (!activeId) return;
    document.getElementById(optionId(activeId))?.scrollIntoView({ block: 'nearest' });
  }, [activeId, optionId]);

  const enabled = flat.filter((i) => !i.disabled);
  const move = (delta: number) => {
    if (enabled.length === 0) return;
    const index = enabled.findIndex((i) => i.id === activeId);
    const next = index === -1 ? 0 : (index + delta + enabled.length) % enabled.length;
    setActiveId(enabled[next]?.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Home':
        if (enabled.length > 0) {
          event.preventDefault();
          setActiveId(enabled[0]?.id);
        }
        break;
      case 'End':
        if (enabled.length > 0) {
          event.preventDefault();
          setActiveId(enabled[enabled.length - 1]?.id);
        }
        break;
      case 'Enter': {
        const item = flat.find((i) => i.id === activeId);
        if (!item || item.disabled) break;
        event.preventDefault();
        if (event.shiftKey) {
          if (item.canSecondary && onSecondary) onSecondary(item.id);
        } else {
          onSelect(item.id);
        }
        break;
      }
      default:
    }
  };

  const hasItems = flat.length > 0;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn('fixed inset-0 z-50 bg-overlay', OVERLAY_MOTION)} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={(event) => {
            if (detail && onBack) {
              event.preventDefault();
              onBack();
            }
          }}
          className={cn(
            // Full-screen sheet below sm; a top-anchored 640px panel from sm (auto margins, no translate, so the zoom never fights it).
            'fixed inset-0 z-50 flex flex-col bg-surface-elevated focus-visible:outline-none',
            'sm:inset-x-0 sm:bottom-auto sm:top-[12vh] sm:mx-auto sm:w-[calc(100vw-2rem)] sm:max-w-[640px] sm:rounded-lg sm:border sm:border-border sm:shadow-lg',
            DIALOG_MOTION,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{ariaLabel}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="sr-only">{description}</DialogPrimitive.Description>
          ) : null}
          {detail ? (
            <div className="flex min-h-0 flex-1 flex-col sm:max-h-[70vh]">
              {onBack ? (
                <div className="flex items-center gap-2 border-b border-border px-2 py-2">
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {backLabel}
                  </button>
                </div>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto">{detail}</div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3">
                <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => onQueryChange(event.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder={placeholder}
                  aria-label={ariaLabel}
                  role="combobox"
                  aria-expanded={hasItems}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={activeId ? optionId(activeId) : undefined}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="h-12 min-w-0 flex-1 bg-transparent text-base text-text outline-none placeholder:text-text-subtle"
                />
                <Kbd aria-hidden="true" className="hidden sm:inline-flex">
                  {KEY_ESC}
                </Kbd>
                <DialogPrimitive.Close className="rounded-md px-2 py-2 text-sm font-medium text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
                  {text.dialog.close}
                </DialogPrimitive.Close>
              </div>
              {header}
              <div
                ref={listRef}
                className="min-h-0 flex-1 overflow-y-auto p-1.5 sm:max-h-[60vh] sm:flex-none"
              >
                {hasItems ? (
                  <div id={listId} role="listbox" aria-label={ariaLabel}>
                    {groups
                      .filter((g) => g.items.length > 0)
                      .map((group) => (
                        <div key={group.id} role="presentation" className="pb-1">
                          <div
                            role="presentation"
                            className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-text-subtle"
                          >
                            {group.label}
                          </div>
                          {group.items.map((item) => {
                            const active = item.id === activeId;
                            const Icon = item.icon;
                            return (
                              <div
                                key={item.id}
                                id={optionId(item.id)}
                                role="option"
                                aria-selected={active}
                                aria-disabled={item.disabled || undefined}
                                data-active={active ? '' : undefined}
                                onMouseMove={() => !item.disabled && !active && setActiveId(item.id)}
                                onClick={() => !item.disabled && onSelect(item.id)}
                                className={cn(
                                  'flex min-h-14 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm text-text md:min-h-12',
                                  'data-[active]:bg-primary-subtle',
                                  item.disabled && 'cursor-not-allowed opacity-60',
                                )}
                              >
                                {Icon ? (
                                  <span
                                    aria-hidden="true"
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text-muted"
                                  >
                                    <Icon className="h-4 w-4" />
                                  </span>
                                ) : null}
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">{item.title}</span>
                                  {item.description ? (
                                    <span className="block truncate text-xs text-text-muted">
                                      {item.description}
                                    </span>
                                  ) : null}
                                  {item.hint ? (
                                    <span className="block truncate text-xs italic text-text-subtle">
                                      {item.hint}
                                    </span>
                                  ) : null}
                                </span>
                                {item.meta ? <span className="flex shrink-0 items-center gap-1">{item.meta}</span> : null}
                                {item.canSecondary && onSecondary && secondaryLabel ? (
                                  <button
                                    type="button"
                                    tabIndex={-1}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      onSecondary(item.id);
                                    }}
                                    className="hidden shrink-0 rounded-md border border-border px-2 py-1 text-xs font-medium text-text-muted hover:bg-surface hover:text-text sm:inline-flex"
                                  >
                                    {secondaryLabel}
                                  </button>
                                ) : null}
                                {active ? (
                                  <CornerDownLeft
                                    className="hidden h-3.5 w-3.5 shrink-0 text-text-muted sm:block"
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                  </div>
                ) : (
                  empty
                )}
              </div>
              {footer}
              <div
                aria-hidden="true"
                className="hidden items-center gap-4 border-t border-border px-3 py-2 text-xs text-text-muted sm:flex"
              >
                <span className="inline-flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> {text.commandPalette.navigate}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Kbd>↵</Kbd> {text.commandPalette.select}
                </span>
                {onSecondary ? (
                  <span className="inline-flex items-center gap-1">
                    <Kbd>{KEY_SHIFT}</Kbd>
                    <Kbd>↵</Kbd> {text.commandPalette.secondary}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Kbd>{KEY_ESC}</Kbd> {text.commandPalette.close}
                </span>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
