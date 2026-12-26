import { DEFAULT_ENTRY_RULES } from '@books/shared';
import type { EntryRuleType, EntryRules } from '@books/shared';
import type { KeyboardEvent } from 'react';

import { useDocumentDefaults } from './queries.js';

/**
 * The company's rules for one kind of entry (T-6502). Until they arrive, or on a client's paper opened by a reviewer
 * (`enabled` false), the usual ones apply; the server checks the real ones either way.
 */
export function useEntryRules(type: EntryRuleType, enabled = true): EntryRules {
  const defaults = useDocumentDefaults(enabled);
  return (enabled ? defaults.data?.entryRules?.[type] : undefined) ?? DEFAULT_ENTRY_RULES;
}

const NEXT = 'input:not([type="hidden"]), select, textarea, button, a[href]';

/** What the narration box needs from the rules: the company's own text shown faintly, and Enter that moves on. */
export function narrationProps(rules: EntryRules) {
  return {
    ...(rules.narrationText ? { placeholder: rules.narrationText } : {}),
    'aria-required': rules.narrationRequired,
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      if (!rules.narrationEnter || event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      // The entry form reads Enter in its header too; this box has already dealt with it.
      event.stopPropagation();
      const all = [...document.querySelectorAll<HTMLElement>(NEXT)].filter((el) => !el.matches(':disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0);
      all[all.indexOf(event.currentTarget) + 1]?.focus();
    },
  };
}

/** A label with the mark of something the company asks for. */
export const askedFor = (label: string, required: boolean): string => (required ? `${label} *` : label);
