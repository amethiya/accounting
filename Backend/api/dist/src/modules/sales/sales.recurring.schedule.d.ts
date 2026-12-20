import { recurringSchedule } from '@books/shared';
/**
 * T-1506 D2: the schedule maths moved to `@books/shared` (`recurring/schedule.ts`) so expenses can use
 * them without importing sales internals. This file only re-exports, so no sales import changes.
 */
export type Schedule = recurringSchedule.Schedule;
export type ScheduleUnit = recurringSchedule.ScheduleUnit;
export declare const effectiveDay: typeof recurringSchedule.effectiveDay, occurrence: typeof recurringSchedule.occurrence, firstOnOrAfter: typeof recurringSchedule.firstOnOrAfter, firstAfter: typeof recurringSchedule.firstAfter, withinLimits: typeof recurringSchedule.withinLimits, nextRunFrom: typeof recurringSchedule.nextRunFrom, nextRunAfter: typeof recurringSchedule.nextRunAfter, upcoming: typeof recurringSchedule.upcoming, scheduleProblem: typeof recurringSchedule.scheduleProblem;
