/**
 * T-2602 - when repeating firm work falls due. Pure: dates are YYYY-MM-DD strings, nothing reads a clock. Used by the API
 * to create tasks and by the web to preview the next one, so both always agree.
 *
 * A rule names a period (a month, a quarter or an April-to-March year) and a due date counted from the END of that period:
 * `dueMonthOffset` months after the period's last month, on `dueDay` (the month's last day when it is shorter).
 */
export const TASK_FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;
export type TaskFrequency = (typeof TASK_FREQUENCIES)[number];

export interface TaskSchedule {
  frequency: TaskFrequency;
  dueDay: number;
  dueMonthOffset: number;
}

export interface TaskOccurrence {
  /** First day of the period the work is for. */
  periodStart: string;
  dueOn: string;
}

const MONTHS: Record<TaskFrequency, number> = { monthly: 1, quarterly: 3, yearly: 12 };
/** Months counted from January; the financial year (and so every period grid) starts in April. */
const FY_START = 3;

const pad = (n: number): string => String(n).padStart(2, '0');
const isoOf = (monthIndex: number, day: number): string => `${Math.floor(monthIndex / 12)}-${pad((monthIndex % 12) + 1)}-${pad(day)}`;
const daysIn = (monthIndex: number): number => new Date(Date.UTC(Math.floor(monthIndex / 12), (monthIndex % 12) + 1, 0)).getUTCDate();
const monthIndexOf = (date: string): number => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/** The start month of the period that contains month `m`. */
function periodStartMonth(m: number, frequency: TaskFrequency): number {
  const size = MONTHS[frequency];
  return m - ((((m - FY_START) % size) + size) % size);
}

/** Every occurrence whose due date lies in `from`..`to`, both included, oldest first. */
export function taskOccurrences(s: TaskSchedule, from: string, to: string): TaskOccurrence[] {
  const size = MONTHS[s.frequency];
  const out: TaskOccurrence[] = [];
  const last = monthIndexOf(to);
  // The due month is start + size - 1 + offset, so begin at the period that could be due in `from`'s month.
  for (let start = periodStartMonth(monthIndexOf(from) - s.dueMonthOffset - size + 1, s.frequency); start + size - 1 + s.dueMonthOffset <= last; start += size) {
    const due = start + size - 1 + s.dueMonthOffset;
    const dueOn = isoOf(due, Math.min(s.dueDay, daysIn(due)));
    if (dueOn >= from && dueOn <= to) out.push({ periodStart: isoOf(start, 1), dueOn });
  }
  return out;
}

/** The first occurrence due on or after `from`. */
export function nextTaskOccurrence(s: TaskSchedule, from: string): TaskOccurrence {
  const horizon = `${Number(from.slice(0, 4)) + 2}${from.slice(4, 8)}28`;
  return taskOccurrences(s, from, horizon)[0]!;
}
