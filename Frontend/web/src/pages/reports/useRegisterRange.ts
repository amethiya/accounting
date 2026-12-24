import { REGISTER_MAX_DAYS } from '@books/shared';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useReportRange } from '../../features/pick-report-range/index.js';

function spanDays(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty ?? 0, (tm ?? 1) - 1, td ?? 1) - Date.UTC(fy ?? 0, (fm ?? 1) - 1, fd ?? 1)) / 86_400_000) + 1;
}

/**
 * The range of a register (T-1723 D3): it lives in the URL, opens on this financial year, and may span at most
 * `REGISTER_MAX_DAYS` days. `enabled` is false for a longer (or reversed) range typed into a link, so no request is sent.
 */
export function useRegisterRange() {
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const days = spanDays(range.dateFrom, range.dateTo);
  const tooLong = days > REGISTER_MAX_DAYS;
  const reversed = range.dateFrom > range.dateTo;
  return { range, setRange, today, startMonth, settings, tooLong, reversed, enabled: !settings.isLoading && !tooLong && !reversed, maxDays: REGISTER_MAX_DAYS };
}

export type RegisterRange = ReturnType<typeof useRegisterRange>;
