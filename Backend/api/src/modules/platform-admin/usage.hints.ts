import type { AdminUsageHintKind, AdminUsageView } from '@books/shared';

type Area = AdminUsageView['areas'][number];
type Hint = AdminUsageView['hints'][number];

const MAX_HINTS = 6;
/** Small numbers prove nothing: below these no hint is given. */
const MIN_SAVES = 20;
const MIN_PEOPLE_BEFORE = 5;

/** Percent, rounded; `whole` is never 0 here. */
const percent = (part: number, whole: number): number => Math.round((part / whole) * 100);

/** Each rule returns the number shown with the hint, or null when there is nothing to say. Order = seriousness. */
const RULES: readonly (readonly [AdminUsageHintKind, (a: Area) => number | null])[] = [
  ['broken', (a) => (a.failures > 0 ? a.failures : null)],
  ['wanted', (a) => (a.planBlocks > 0 ? a.planBlocks : null)],
  [
    'confusing',
    (a) => {
      const tries = a.changes + a.corrections;
      const share = tries >= MIN_SAVES ? percent(a.corrections, tries) : 0;
      return share >= 25 ? share : null;
    },
  ],
  [
    'falling',
    (a) => {
      const drop = a.previousPeople >= MIN_PEOPLE_BEFORE ? percent(a.previousPeople - a.people, a.previousPeople) : 0;
      return drop >= 30 ? drop : null;
    },
  ],
  ['slow', (a) => (a.slow >= 10 ? a.slow : null)],
];

/** What to look at first: by kind of problem, then the largest number, at most six lines. */
export function usageHints(areas: Area[]): Hint[] {
  return RULES.flatMap(([kind, rule]) =>
    areas
      .flatMap((a) => {
        const value = rule(a);
        return value === null ? [] : [{ kind, area: a.area, value }];
      })
      .sort((x, y) => y.value - x.value),
  ).slice(0, MAX_HINTS);
}
