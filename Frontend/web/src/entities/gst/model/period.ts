import { GST_FIRST_PERIOD, isPeriodAllowed, periodLabel, periodRange } from '@books/shared';
import type { GstReturnFrequency } from '@books/shared';

export type GstPeriodKind = 'month' | 'quarter';

export function periodKind(period: string): GstPeriodKind {
  return period.includes('-Q') ? 'quarter' : 'month';
}

/** "Sep 2026" / "Jul–Sep 2026" in the active language. */
export function formatGstPeriod(period: string, language = 'en'): string {
  return periodLabel(period, language);
}

/** A link into a GST page for one period, e.g. `periodRoute('/gst/gstr1', '2026-09', { section: 'b2b' })`. The period lives in the URL (T-1911 D2). */
export function periodRoute(path: string, period: string, extra: Record<string, string> = {}): string {
  const qs = new URLSearchParams({ period, ...extra });
  return `${path}?${qs.toString()}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** The financial year (start year) a month belongs to. */
function fyOfMonth(ym: string): number {
  const year = Number(ym.slice(0, 4));
  return Number(ym.slice(5)) >= 4 ? year : year - 1;
}

export function fyStartOf(period: string): number {
  return periodRange(period).fyStartYear;
}

/** "FY 2026-27" for the financial year starting in `fyStart`. */
export function fyLabel(fyStart: number): string {
  return `${fyStart}-${pad2((fyStart + 1) % 100)}`;
}

/** Financial years that hold at least one allowed period, newest first. */
export function availableFinancialYears(today: string): number[] {
  const first = fyOfMonth(GST_FIRST_PERIOD);
  const last = fyOfMonth(today.slice(0, 7));
  const out: number[] = [];
  for (let y = last; y >= first; y -= 1) out.push(y);
  return out;
}

export interface PeriodChoice {
  period: string;
  /** Short chip text: "Sep" or "Jul–Sep". */
  short: string;
  disabled: boolean;
}

/** The twelve months or four quarters of a financial year, April first; periods outside the allowed window are disabled. */
export function periodsOfYear(kind: GstPeriodKind, fyStart: number, today: string, language = 'en'): PeriodChoice[] {
  const out: PeriodChoice[] = [];
  if (kind === 'month') {
    for (let i = 0; i < 12; i += 1) {
      const month = ((i + 3) % 12) + 1;
      const year = month >= 4 ? fyStart : fyStart + 1;
      const period = `${year}-${pad2(month)}`;
      out.push({ period, short: periodLabel(period, language).split(' ')[0] ?? period, disabled: !isPeriodAllowed(period, today) });
    }
  } else {
    for (let q = 1; q <= 4; q += 1) {
      const period = `${fyStart}-Q${q}`;
      const label = periodLabel(period, language);
      out.push({ period, short: label.replace(/\s\d{4}.*$/, '').replace(/\s\d{4}–/, '–'), disabled: !isPeriodAllowed(period, today) });
    }
  }
  return out;
}

/** The latest allowed period of a kind; the default for a monthly filer is last month (the one being filed), for a quarterly filer the last complete quarter. */
export function defaultPeriod(frequency: GstReturnFrequency, today: string): string {
  const kind: GstPeriodKind = frequency === 'quarterly' ? 'quarter' : 'month';
  if (kind === 'month') {
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    const prev = month === 1 ? `${year - 1}-12` : `${year}-${pad2(month - 1)}`;
    return isPeriodAllowed(prev, today) ? prev : today.slice(0, 7);
  }
  const years = availableFinancialYears(today);
  for (const fy of years) {
    for (let q = 4; q >= 1; q -= 1) {
      const period = `${fy}-Q${q}`;
      if (isPeriodAllowed(period, today)) return period;
    }
  }
  return `${years[0] ?? 2017}-Q1`;
}

/** Switches Month/Quarter keeping the user's place: the quarter that holds the month, or the last allowed month of the quarter. */
export function convertPeriod(period: string, to: GstPeriodKind, today: string): string {
  if (periodKind(period) === to) return period;
  if (to === 'quarter') {
    const fy = fyOfMonth(period);
    const month = Number(period.slice(5));
    let q = Math.floor(((month + 8) % 12) / 3) + 1;
    while (q > 1 && !isPeriodAllowed(`${fy}-Q${q}`, today)) q -= 1;
    return `${fy}-Q${q}`;
  }
  const months = periodRange(period).months;
  for (let i = months.length - 1; i >= 0; i -= 1) {
    if (isPeriodAllowed(months[i]!, today)) return months[i]!;
  }
  return months[0]!;
}

const REMEMBER_KEY = (companyKey: string) => `books.gst.period.${companyKey}`;

/** The period last used for this company, only while the filing frequency is still the one it was chosen under. try/catch: storage can be blocked. */
export function readRememberedPeriod(companyKey: string, frequency: GstReturnFrequency, today: string): string | null {
  try {
    const raw = window.localStorage.getItem(REMEMBER_KEY(companyKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { period?: unknown; frequency?: unknown };
    if (typeof parsed.period !== 'string' || parsed.frequency !== frequency) return null;
    return isPeriodAllowed(parsed.period, today) ? parsed.period : null;
  } catch {
    return null;
  }
}

export function rememberPeriod(companyKey: string, period: string, frequency: GstReturnFrequency): void {
  try {
    window.localStorage.setItem(REMEMBER_KEY(companyKey), JSON.stringify({ period, frequency }));
  } catch {
    // storage unavailable: the URL still carries the period
  }
}
