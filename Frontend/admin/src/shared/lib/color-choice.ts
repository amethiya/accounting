import { COLOR_COMBINATIONS } from '@books/theme/palette';
import type { ColorCombination } from '@books/theme/palette';

/** `standard` is the look of the brand itself; the rest are the ready-made combinations. */
export type ColorChoiceId = 'standard' | ColorCombination['id'];

/** Kept per browser and through sign-out, like light and dark (`theme-mode.ts`). */
export const COLOR_CHOICE_STORAGE_KEY = 'booksERP.admin.colors';

export const combinationOf = (id: string | null): ColorCombination | undefined => COLOR_COMBINATIONS.find((c) => c.id === id);

/** Nothing saved, or a combination that no longer exists, is the standard look. */
export function readColorChoice(): ColorChoiceId {
  try {
    return combinationOf(window.localStorage.getItem(COLOR_CHOICE_STORAGE_KEY))?.id ?? 'standard';
  } catch {
    return 'standard';
  }
}

export function writeColorChoice(id: ColorChoiceId): void {
  try {
    window.localStorage.setItem(COLOR_CHOICE_STORAGE_KEY, id);
  } catch {
    // Storage blocked or full: the choice still applies until the page is closed.
  }
}
