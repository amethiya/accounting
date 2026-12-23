/** Year pickers for the specialist reports. `start` is the first day of the running financial year, as the server gave it. */
export interface YearOption {
  value: string;
  label: string;
}

/** `2025-26` for a year starting in 2025. */
export const yearLabel = (start: string): string => `${start.slice(0, 4)}-${String((Number(start.slice(0, 4)) + 1) % 100).padStart(2, '0')}`;

/** The running year and the ones before it, newest first. */
export function yearOptions(start: string | undefined, count = 6): YearOption[] {
  if (!start) return [];
  return Array.from({ length: count }, (_, i) => {
    const value = `${Number(start.slice(0, 4)) - i}${start.slice(4)}`;
    return { value, label: yearLabel(value) };
  });
}
