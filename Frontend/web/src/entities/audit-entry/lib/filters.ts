import type { AuditFilters } from '@books/shared';

import { addDaysIso, isIsoDate, todayIso } from '../../../shared/lib/dates.js';

export const AUDIT_PRESETS = ['today', '7d', '30d', 'fy', 'custom'] as const;
export type AuditPreset = (typeof AUDIT_PRESETS)[number];
export const DEFAULT_AUDIT_PRESET: AuditPreset = '30d';

/** What the filters bar holds and the URL carries (D2). Empty string = not set. */
export interface AuditFilterState {
  preset: AuditPreset;
  /** Only read when `preset` is `custom`. */
  from: string;
  to: string;
  user: string;
  /** The module prefix, e.g. `sales` (sent as `sales.`). */
  area: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilterState = {
  preset: DEFAULT_AUDIT_PRESET,
  from: '',
  to: '',
  user: '',
  area: '',
  action: '',
  entityType: '',
  entityId: '',
  requestId: '',
};

export function isAuditPreset(value: string | null | undefined): value is AuditPreset {
  return (AUDIT_PRESETS as readonly string[]).includes(value ?? '');
}

/** The first day of the current financial year, from the company's start month (1-12). */
export function financialYearStart(today: string, startMonth: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const fyYear = month >= startMonth ? year : year - 1;
  return `${String(fyYear).padStart(4, '0')}-${String(startMonth).padStart(2, '0')}-01`;
}

/** The inclusive day range a state stands for. A custom range may be open-ended. */
export function resolveAuditRange(state: AuditFilterState, startMonth: number): { fromDate?: string; toDate?: string } {
  const today = todayIso();
  switch (state.preset) {
    case 'today':
      return { fromDate: today, toDate: today };
    case '7d':
      return { fromDate: addDaysIso(today, -6), toDate: today };
    case 'fy':
      return { fromDate: financialYearStart(today, startMonth), toDate: today };
    case 'custom':
      return {
        ...(isIsoDate(state.from) ? { fromDate: state.from } : {}),
        ...(isIsoDate(state.to) ? { toDate: state.to } : {}),
      };
    case '30d':
    default:
      return { fromDate: addDaysIso(today, -29), toDate: today };
  }
}

/** The API filters (list and export share them). */
export function toAuditApiFilters(state: AuditFilterState, startMonth: number): AuditFilters {
  return {
    ...resolveAuditRange(state, startMonth),
    ...(state.user ? { actorUserId: state.user } : {}),
    ...(state.action ? { action: state.action } : state.area ? { actionPrefix: `${state.area}.` } : {}),
    ...(state.entityType ? { entityType: state.entityType } : {}),
    ...(state.entityId.trim() ? { entityId: state.entityId.trim() } : {}),
    ...(state.requestId ? { requestId: state.requestId } : {}),
  };
}

/** True when anything differs from the default view. */
export function hasActiveAuditFilters(state: AuditFilterState): boolean {
  return (
    state.preset !== DEFAULT_AUDIT_PRESET ||
    !!(state.user || state.area || state.action || state.entityType || state.entityId || state.requestId)
  );
}
