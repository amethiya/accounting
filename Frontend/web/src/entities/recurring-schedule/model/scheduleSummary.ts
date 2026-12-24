import type { RecurringScheduleInput } from '@books/shared';

type DynamicT = (key: string, options?: object) => string;

/**
 * The one-line schedule, e.g. "Every month on day 5" (T-1313 D4). The wording is per unit, with a plural form on the
 * repeat count and a variant that names the day of the month (months and years). `t` is any translator that has the `common` namespace loaded.
 */
export function scheduleSummary(t: unknown, schedule: RecurringScheduleInput): string {
  const tt = t as DynamicT;
  const withDay = schedule.unit !== 'week' && schedule.dayOfMonth !== null && schedule.dayOfMonth !== undefined;
  const key = `common:recurring.summary.${schedule.unit}${withDay ? 'Day' : ''}`;
  return tt(key, { count: schedule.every, day: schedule.dayOfMonth ?? '' });
}
