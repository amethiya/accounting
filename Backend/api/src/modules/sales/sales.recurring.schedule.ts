import { recurringSchedule } from '@books/shared';

/**
 * T-1506 D2: the schedule maths moved to `@books/shared` (`recurring/schedule.ts`) so expenses can use
 * them without importing sales internals. This file only re-exports, so no sales import changes.
 */
export type Schedule = recurringSchedule.Schedule;
export type ScheduleUnit = recurringSchedule.ScheduleUnit;
export const {
  effectiveDay,
  occurrence,
  firstOnOrAfter,
  firstAfter,
  withinLimits,
  nextRunFrom,
  nextRunAfter,
  upcoming,
  scheduleProblem,
} = recurringSchedule;
