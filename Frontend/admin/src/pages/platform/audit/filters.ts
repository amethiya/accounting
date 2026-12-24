import type { AuditFilters } from '@books/shared';

import { addDaysIso, isIsoDate, todayIso } from '../../../shared/lib/dates.js';

export const AUDIT_PRESETS = ['today', '7d', '30d', '90d', 'custom'] as const;
export type AuditPreset = (typeof AUDIT_PRESETS)[number];
export const DEFAULT_AUDIT_PRESET: AuditPreset = '30d';

/** What the filters bar holds and the URL carries (D2). Empty string = not set. */
export interface AuditFilterState {
  preset: AuditPreset;
  /** Only read when `preset` is `custom`. */
  from: string;
  to: string;
  user: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  /** Platform scope only: `platform`, `partner`, `ca_firm` or `company`. */
  scopeType: string;
  /** Platform scope only: a company id, set from a row's "Filter to this company" action. */
  companyId: string;
}

export function isAuditPreset(value: string | null | undefined): value is AuditPreset {
  return (AUDIT_PRESETS as readonly string[]).includes(value ?? '');
}

/** The inclusive day range a state stands for. A custom range may be open-ended. */
export function resolveAuditRange(state: AuditFilterState): { fromDate?: string; toDate?: string } {
  const today = todayIso();
  switch (state.preset) {
    case 'today':
      return { fromDate: today, toDate: today };
    case '7d':
      return { fromDate: addDaysIso(today, -6), toDate: today };
    case '90d':
      return { fromDate: addDaysIso(today, -89), toDate: today };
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

/** The API filters (list and export share them). Scope and company are sent only when the caller may use them (platform scope). */
export function toAuditApiFilters(state: AuditFilterState, platform: boolean): AuditFilters {
  return {
    ...resolveAuditRange(state),
    ...(state.user ? { actorUserId: state.user } : {}),
    ...(state.action ? { action: state.action } : {}),
    ...(state.entityType ? { entityType: state.entityType } : {}),
    ...(state.entityId.trim() ? { entityId: state.entityId.trim() } : {}),
    ...(state.requestId ? { requestId: state.requestId } : {}),
    ...(platform && state.scopeType ? { scopeType: state.scopeType as NonNullable<AuditFilters['scopeType']> } : {}),
    ...(platform && state.companyId ? { companyId: state.companyId } : {}),
  };
}

/** True when anything differs from the default view. */
export function hasActiveAuditFilters(state: AuditFilterState): boolean {
  return (
    state.preset !== DEFAULT_AUDIT_PRESET ||
    !!(state.user || state.action || state.entityType || state.entityId || state.requestId || state.scopeType || state.companyId)
  );
}
