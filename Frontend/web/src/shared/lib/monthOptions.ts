/** The twelve months as choices, "1" to "12", named in the given language. */
export function monthOptions(locale: string): { value: string; label: string }[] {
  const name = new Intl.DateTimeFormat(locale, { month: 'long' });
  return Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: name.format(new Date(2000, index, 1)) }));
}
