import type { RecurringScheduleInput, RecurringUnit } from '@books/shared';

import { encodeFieldIssue } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';

/** Field problems keyed by form field (`schedule.*`), as the schedule form shows them. */
export type FormErrors = Record<string, string>;

/** The schedule section of a recurring profile as the form holds it (T-1313 D5): strings for what the user types. */
export interface ScheduleState {
  unit: RecurringUnit;
  every: string;
  dayOfMonth: string;
  startDate: string;
  endKind: 'never' | 'date' | 'count';
  endDate: string;
  maxOccurrences: string;
}

export const newScheduleState = (): ScheduleState => ({
  unit: 'month',
  every: '1',
  dayOfMonth: '',
  startDate: todayIso(),
  endKind: 'never',
  endDate: '',
  maxOccurrences: '',
});

export function scheduleStateFrom(schedule: RecurringScheduleInput): ScheduleState {
  return {
    unit: schedule.unit,
    every: String(schedule.every),
    dayOfMonth: schedule.dayOfMonth ? String(schedule.dayOfMonth) : '',
    startDate: schedule.startDate,
    endKind: schedule.endDate ? 'date' : schedule.maxOccurrences ? 'count' : 'never',
    endDate: schedule.endDate ?? '',
    maxOccurrences: schedule.maxOccurrences ? String(schedule.maxOccurrences) : '',
  };
}

const int = (raw: string): number | null => (/^\d{1,4}$/.test(raw.trim()) ? Number(raw.trim()) : null);

/**
 * Client checks on the schedule before a save. The date maths itself lives on the server only (T-1306 D2, T-1313 D5:
 * one schedule implementation); these checks just catch what is plainly wrong so the user need not wait for a 422.
 */
export function validateSchedule(state: ScheduleState): { schedule: RecurringScheduleInput | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const every = int(state.every);
  if (state.every.trim() === '') errors['schedule.every'] = encodeFieldIssue({ code: 'REQUIRED' });
  else if (every === null || every < 1) errors['schedule.every'] = encodeFieldIssue({ code: 'TOO_SMALL', params: { min: 1 } });
  else if (every > 12) errors['schedule.every'] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: 12 } });
  const day = state.dayOfMonth.trim() === '' ? null : int(state.dayOfMonth);
  if (state.unit !== 'week' && state.dayOfMonth.trim() !== '' && (day === null || day < 1 || day > 31)) {
    errors['schedule.dayOfMonth'] = encodeFieldIssue({ code: 'TOO_LARGE', params: { max: 31 } });
  }
  if (!state.startDate) errors['schedule.startDate'] = encodeFieldIssue({ code: 'REQUIRED' });
  if (state.endKind === 'date') {
    if (!state.endDate) errors['schedule.endDate'] = encodeFieldIssue({ code: 'REQUIRED' });
    else if (state.startDate && state.endDate < state.startDate) errors['schedule.endDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
  }
  const count = state.endKind === 'count' ? int(state.maxOccurrences) : null;
  if (state.endKind === 'count' && (count === null || count < 1)) errors['schedule.maxOccurrences'] = encodeFieldIssue({ code: 'TOO_SMALL', params: { min: 1 } });
  if (Object.keys(errors).length > 0 || every === null) return { schedule: null, errors };
  return {
    errors,
    schedule: {
      unit: state.unit,
      every,
      ...(state.unit !== 'week' && day !== null ? { dayOfMonth: day } : {}),
      startDate: state.startDate,
      ...(state.endKind === 'date' ? { endDate: state.endDate } : {}),
      ...(state.endKind === 'count' && count !== null ? { maxOccurrences: count } : {}),
    },
  };
}

/** Maps the server's `schedule.*` field problems onto the form's field keys (they already match). */
export const SCHEDULE_FIELD_PREFIX = 'schedule.';
