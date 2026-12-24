import { toIsoDate } from '../../shared/lib/dates';

export const DUE = ['today', 'tomorrow', 'week', 'month', 'none'] as const;
export type Due = (typeof DUE)[number];

export function dueDate(due: Due, today = new Date()): string | null {
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const date = { today, tomorrow: new Date(y, m, d + 1), week: new Date(y, m, d + 7), month: new Date(y, m + 1, 0), none: null }[due];
  return date ? toIsoDate(date) : null;
}
