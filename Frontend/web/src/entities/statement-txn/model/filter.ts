import type { StatementTxnFilter } from '@books/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * The transactions screen's filter model (T-0411, U1).
 *
 * Two kinds of state live in the URL:
 * - **immediate:** the Unassigned/Assigned/All tab (`assignment`), the search
 *   box, sort, page and page size;
 * - **applied:** the filter bar's fields. The bar edits a *draft* and only the
 *   Apply button writes it to the URL, so one Apply is one history entry and
 *   one request.
 */

export type TxnAssignmentTab = 'unassigned' | 'assigned' | 'all';
/** T-0803 D5: which rows to list by posting state. `all` is the server default and is not written to the URL. */
export type TxnPostingTab = 'unposted' | 'posted' | 'all';
export type TxnDirection = 'debit' | 'credit';
export type TxnFlagFilter = 'low_confidence' | 'balance_mismatch' | 'duplicate';

/** The filter-bar fields that wait for Apply. Absent = "any". */
export interface TxnFilterFields {
  /** A party id, or the literal `'none'` for unidentified rows. */
  detectedPartyId?: string | undefined;
  direction?: TxnDirection | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  bankAccountId?: string | undefined;
  uploadId?: string | undefined;
  flags?: TxnFlagFilter | undefined;
  /** Lines that a bank rule filled in (T-5501). */
  filledBy?: 'rule' | undefined;
}

export const TXN_FILTER_FIELD_KEYS = [
  'detectedPartyId',
  'direction',
  'dateFrom',
  'dateTo',
  'bankAccountId',
  'uploadId',
  'flags',
  'filledBy',
] as const satisfies ReadonlyArray<keyof TxnFilterFields>;

export const TXN_SORT_KEYS = ['txnDate', 'amount', 'confidence'] as const;

const ASSIGNMENT_TABS: readonly TxnAssignmentTab[] = ['unassigned', 'assigned', 'all'];
const POSTING_TABS: readonly TxnPostingTab[] = ['unposted', 'posted', 'all'];
const DIRECTIONS: readonly TxnDirection[] = ['debit', 'credit'];
const FLAGS: readonly TxnFlagFilter[] = ['low_confidence', 'balance_mismatch', 'duplicate'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function pick<T extends string>(raw: string | null, allowed: readonly T[]): T | undefined {
  return allowed.find((value) => value === raw);
}

function readFields(params: URLSearchParams): TxnFilterFields {
  const detected = params.get('detectedPartyId');
  const bank = params.get('bankAccountId');
  const upload = params.get('uploadId');
  const from = params.get('dateFrom');
  const to = params.get('dateTo');
  return {
    detectedPartyId: detected && (detected === 'none' || UUID.test(detected)) ? detected : undefined,
    direction: pick(params.get('direction'), DIRECTIONS),
    dateFrom: from && ISO_DATE.test(from) ? from : undefined,
    dateTo: to && ISO_DATE.test(to) ? to : undefined,
    bankAccountId: bank && UUID.test(bank) ? bank : undefined,
    uploadId: upload && UUID.test(upload) ? upload : undefined,
    flags: pick(params.get('flags'), FLAGS),
    filledBy: pick(params.get('filledBy'), ['rule']),
  };
}

/** How many filter-bar fields are set (drives the "Filters (n)" button below `md`). */
export function countActiveFields(fields: TxnFilterFields): number {
  return TXN_FILTER_FIELD_KEYS.filter((key) => fields[key] !== undefined).length;
}

/** `dateFrom` after `dateTo` is invalid: the bar shows an inline error and disables Apply. */
export function isInvertedDateRange(fields: TxnFilterFields): boolean {
  return Boolean(fields.dateFrom && fields.dateTo && fields.dateFrom > fields.dateTo);
}

/** The API filter for the applied state: `assignment` always present, every other key only when set. */
export function toApiFilter(
  assignment: TxnAssignmentTab,
  search: string,
  fields: TxnFilterFields,
  posting: TxnPostingTab = 'all',
): StatementTxnFilter {
  const filter: StatementTxnFilter = { assignment };
  // Posted rows are always assigned, so the posting filter has no meaning (and is not sent) on the Unassigned tab.
  if (posting !== 'all' && assignment !== 'unassigned') {
    filter.posting = posting;
  }
  for (const key of TXN_FILTER_FIELD_KEYS) {
    const value = fields[key];
    if (value !== undefined) {
      (filter as Record<string, unknown>)[key] = value;
    }
  }
  if (search) {
    filter.search = search;
  }
  return filter;
}

export interface TxnSort {
  key: string;
  dir: 'asc' | 'desc';
}

function readSort(raw: string | null): TxnSort | null {
  const match = raw ? /^([a-zA-Z0-9_.]+):(asc|desc)$/.exec(raw) : null;
  if (!match || !match[1] || !(TXN_SORT_KEYS as readonly string[]).includes(match[1])) {
    return null;
  }
  return { key: match[1], dir: match[2] as 'asc' | 'desc' };
}

function readPositiveInt(raw: string | null, fallback: number): number {
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

export interface TxnUrlState {
  assignment: TxnAssignmentTab;
  posting: TxnPostingTab;
  /** Committed (debounced) search. */
  search: string;
  /** Raw text for the box. */
  searchInput: string;
  fields: TxnFilterFields;
  sort: TxnSort | null;
  page: number;
  pageSize: number;
  setSearchInput: (value: string) => void;
  setAssignment: (tab: TxnAssignmentTab) => void;
  setPosting: (tab: TxnPostingTab) => void;
  /** Writes the draft into the URL (one history entry) and returns to page 1. */
  applyFields: (fields: TxnFilterFields) => void;
  setSort: (sort: TxnSort | null) => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
}

/** URL-is-the-state for the transactions screen. See the module comment for what applies immediately. */
export function useTxnUrlState(defaultPageSize = 50, searchDebounceMs = 300): TxnUrlState {
  const [searchParams, setSearchParams] = useSearchParams();

  const assignment = pick(searchParams.get('assignment'), ASSIGNMENT_TABS) ?? 'unassigned';
  const posting = pick(searchParams.get('posting'), POSTING_TABS) ?? 'all';
  const committedSearch = searchParams.get('search')?.trim() ?? '';
  const [searchInput, setSearchInputState] = useState(committedSearch);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSearchInputState(committedSearch);
  }, [committedSearch]);
  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const commit = useCallback(
    (mutate: (params: URLSearchParams) => void, resetPage: boolean) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        mutate(next);
        if (resetPage) next.delete('page');
        return next;
      });
    },
    [setSearchParams],
  );

  const setSearchInput = useCallback(
    (value: string) => {
      setSearchInputState(value);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const trimmed = value.trim();
        commit((params) => {
          if (trimmed) params.set('search', trimmed);
          else params.delete('search');
        }, true);
      }, searchDebounceMs);
    },
    [commit, searchDebounceMs],
  );

  const setAssignment = useCallback(
    (tab: TxnAssignmentTab) => {
      commit((params) => {
        if (tab === 'unassigned') params.delete('assignment');
        else params.set('assignment', tab);
      }, true);
    },
    [commit],
  );

  const setPosting = useCallback(
    (tab: TxnPostingTab) => {
      commit((params) => {
        if (tab === 'all') params.delete('posting');
        else params.set('posting', tab);
      }, true);
    },
    [commit],
  );

  const applyFields = useCallback(
    (fields: TxnFilterFields) => {
      commit((params) => {
        for (const key of TXN_FILTER_FIELD_KEYS) {
          const value = fields[key];
          if (value) params.set(key, value);
          else params.delete(key);
        }
      }, true);
    },
    [commit],
  );

  const setSort = useCallback(
    (sort: TxnSort | null) => {
      commit((params) => {
        if (sort) params.set('sort', `${sort.key}:${sort.dir}`);
        else params.delete('sort');
      }, true);
    },
    [commit],
  );

  const setPage = useCallback(
    (page: number) => {
      commit((params) => {
        if (page <= 1) params.delete('page');
        else params.set('page', String(page));
      }, false);
    },
    [commit],
  );

  const setPageSize = useCallback(
    (pageSize: number) => {
      commit((params) => {
        params.set('pageSize', String(pageSize));
      }, true);
    },
    [commit],
  );

  const paramsKey = searchParams.toString();
  // Keyed on the serialised params so `fields` stays referentially stable across unrelated renders.
  const fields = useMemo(() => readFields(new URLSearchParams(paramsKey)), [paramsKey]);

  return {
    assignment,
    posting,
    search: committedSearch,
    searchInput,
    fields,
    sort: readSort(searchParams.get('sort')),
    page: readPositiveInt(searchParams.get('page'), 1),
    pageSize: readPositiveInt(searchParams.get('pageSize'), defaultPageSize),
    setSearchInput,
    setAssignment,
    setPosting,
    applyFields,
    setSort,
    setPage,
    setPageSize,
  };
}
