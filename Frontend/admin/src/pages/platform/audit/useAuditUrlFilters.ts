import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DEFAULT_AUDIT_PRESET, isAuditPreset } from './filters.js';
import type { AuditFilterState } from './filters.js';
import { isIsoDate } from '../../../shared/lib/dates.js';

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 50;

const KEYS = {
  preset: 'range',
  from: 'from',
  to: 'to',
  user: 'user',
  action: 'action',
  entityType: 'type',
  entityId: 'id',
  requestId: 'request',
  scopeType: 'scope',
  companyId: 'company',
} as const satisfies Record<keyof AuditFilterState, string>;

export interface AuditUrlFilters {
  state: AuditFilterState;
  page: number;
  pageSize: number;
  /** Changing any filter returns to page 1. */
  setFilters: (patch: Partial<AuditFilterState>) => void;
  clearFilters: () => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
}

/** The audit filters, page and page size as the URL query string (D2): shareable, back-button friendly, survives reload. */
export function useAuditUrlFilters(): AuditUrlFilters {
  const [params, setParams] = useSearchParams();

  const state = useMemo<AuditFilterState>(() => {
    const preset = params.get(KEYS.preset);
    const from = params.get(KEYS.from) ?? '';
    const to = params.get(KEYS.to) ?? '';
    return {
      preset: isAuditPreset(preset) ? preset : DEFAULT_AUDIT_PRESET,
      from: isIsoDate(from) ? from : '',
      to: isIsoDate(to) ? to : '',
      user: params.get(KEYS.user) ?? '',
      action: params.get(KEYS.action) ?? '',
      entityType: params.get(KEYS.entityType) ?? '',
      entityId: params.get(KEYS.entityId) ?? '',
      requestId: params.get(KEYS.requestId) ?? '',
      scopeType: params.get(KEYS.scopeType) ?? '',
      companyId: params.get(KEYS.companyId) ?? '',
    };
  }, [params]);

  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const requestedSize = Number.parseInt(params.get('pageSize') ?? '', 10);
  const pageSize = PAGE_SIZES.includes(requestedSize) ? requestedSize : DEFAULT_PAGE_SIZE;

  const setFilters = useCallback(
    (patch: Partial<AuditFilterState>) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [field, value] of Object.entries(patch) as [keyof AuditFilterState, string][]) {
          const key = KEYS[field];
          if (!value || (field === 'preset' && value === DEFAULT_AUDIT_PRESET)) next.delete(key);
          else next.set(key, value);
        }
        // Dates only mean something for the custom range.
        if (patch.preset && patch.preset !== 'custom') {
          next.delete(KEYS.from);
          next.delete(KEYS.to);
        }
        next.delete('page');
        return next;
      });
    },
    [setParams],
  );

  const clearFilters = useCallback(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const key of Object.values(KEYS)) next.delete(key);
      next.delete('page');
      return next;
    });
  }, [setParams]);

  const setPage = useCallback(
    (value: number) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value <= 1) next.delete('page');
        else next.set('page', String(value));
        return next;
      });
    },
    [setParams],
  );

  const setPageSize = useCallback(
    (value: number) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value === DEFAULT_PAGE_SIZE) next.delete('pageSize');
        else next.set('pageSize', String(value));
        next.delete('page');
        return next;
      });
    },
    [setParams],
  );

  return { state, page, pageSize, setFilters, clearFilters, setPage, setPageSize };
}
