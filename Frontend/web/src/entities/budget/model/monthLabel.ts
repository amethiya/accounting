/** `2026-04-01` as a short month in the active language: "Apr 26". */
export function monthLabel(monthStart: string, language: string): string {
  const [year = 0, month = 1] = monthStart.split('-').map((part) => Number.parseInt(part, 10));
  return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: '2-digit' }).format(new Date(year, month - 1, 1));
}
