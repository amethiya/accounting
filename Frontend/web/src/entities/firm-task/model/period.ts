import type { TaskFrequency } from '@books/shared';

/** What a repeating task is for: "Nov 2026", "Oct 2026 – Dec 2026" or "FY 2026-27". `start` is the period's first day. */
export function taskPeriodLabel(frequency: TaskFrequency, start: string, language: string): string {
  const year = Number(start.slice(0, 4));
  if (frequency === 'yearly') return `FY ${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  const month = new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const from = new Date(`${start}T00:00:00Z`);
  if (frequency === 'monthly') return month.format(from);
  return `${month.format(from)} – ${month.format(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 1)))}`;
}

export const PRACTICE_TASKS_PATH = '/practice/tasks';
export const PRACTICE_TASK_CLIENTS_PATH = '/practice/tasks/clients';
export const PRACTICE_TASK_REPEATING_PATH = '/practice/tasks/repeating';
/** One client's tasks; `create` also opens the new-task form for that client. */
export const clientTasksRoute = (companyId: string, create = false): string => `${PRACTICE_TASKS_PATH}?client=${companyId}${create ? '&new=1' : ''}`;
