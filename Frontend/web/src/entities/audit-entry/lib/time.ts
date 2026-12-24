/** `dd-MM-yyyy HH:mm` in Asia/Kolkata (D3), through `Intl` so the digits follow the UI language. */
export function formatAuditTime(iso: string, language: string, withSeconds = false): string {
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' as const } : {}),
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const time = `${get('hour')}:${get('minute')}${withSeconds ? `:${get('second')}` : ''}`;
  return `${get('day')}-${get('month')}-${get('year')} ${time}`;
}
