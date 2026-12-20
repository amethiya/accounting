/** `2026-04` as a short month and year in the UI language ("Apr 2026"); the raw key when it is not a month. */
export function monthKeyLabel(key: string, language: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return key;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  try {
    return new Intl.DateTimeFormat(language === 'pseudo' ? 'en' : language, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return key;
  }
}
