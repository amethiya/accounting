import { QUEUE_SEARCH_MIN } from '@books/shared';
import type { QueueState } from '@books/shared';

import type { QueueFilters } from '../../../shared/api/practiceReview.js';

/**
 * The inbox's whole view state lives in the URL (T-1102 D3): reload, Back, a shared link and the
 * review screen's j/k order all reproduce it. This is the codec between the query string and the
 * typed state; anything unrecognised or malformed is dropped, so an illegal value never reaches the API.
 */

export const QUEUE_TABS: readonly QueueState[] = ['submitted', 'returned', 'decided'];
export const QUEUE_SORT_KEYS = ['submittedAt', 'documentDate', 'amount', 'stateChangedAt'] as const;
export type QueueSortKey = (typeof QUEUE_SORT_KEYS)[number];
export interface QueueSort {
  key: QueueSortKey;
  dir: 'asc' | 'desc';
}

export interface QueueViewState {
  tab: QueueState;
  companyId: string[];
  documentType: string[];
  dateFrom: string;
  dateTo: string;
  amountMin: string;
  amountMax: string;
  clean: boolean;
  overSla: boolean;
  search: string;
  /** Null means the tab's default order. */
  sort: QueueSort | null;
}

/** Waiting items oldest first (SLA work); returned and decided items newest first. */
export function defaultSort(tab: QueueState): QueueSort {
  return tab === 'submitted' ? { key: 'submittedAt', dir: 'asc' } : { key: 'stateChangedAt', dir: 'desc' };
}

export function effectiveSort(state: QueueViewState): QueueSort {
  return state.sort ?? defaultSort(state.tab);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^\d{1,16}(\.\d{1,2})?$/;
const MAX_CLIENTS = 50;

export function parseQueueSearch(params: URLSearchParams): QueueViewState {
  const tabRaw = params.get('tab');
  const tab = QUEUE_TABS.find((t) => t === tabRaw) ?? 'submitted';
  const sortRaw = /^([a-zA-Z]+):(asc|desc)$/.exec(params.get('sort') ?? '');
  const sortKey = QUEUE_SORT_KEYS.find((k) => k === sortRaw?.[1]);
  const search = (params.get('q') ?? '').trim();
  return {
    tab,
    companyId: [...new Set(params.getAll('client').filter((v) => UUID.test(v)))].slice(0, MAX_CLIENTS),
    documentType: [...new Set(params.getAll('type').filter((v) => /^[a-z0-9_]{1,41}$/.test(v)))].slice(0, 20),
    dateFrom: ISO_DATE.test(params.get('from') ?? '') ? (params.get('from') as string) : '',
    dateTo: ISO_DATE.test(params.get('to') ?? '') ? (params.get('to') as string) : '',
    amountMin: DECIMAL.test(params.get('min') ?? '') ? (params.get('min') as string) : '',
    amountMax: DECIMAL.test(params.get('max') ?? '') ? (params.get('max') as string) : '',
    clean: params.get('clean') === '1',
    overSla: params.get('overSla') === '1',
    search: search.length >= QUEUE_SEARCH_MIN ? search : '',
    sort: sortKey && sortRaw ? { key: sortKey, dir: sortRaw[2] as 'asc' | 'desc' } : null,
  };
}

export function writeQueueSearch(state: QueueViewState): URLSearchParams {
  const out = new URLSearchParams();
  if (state.tab !== 'submitted') out.set('tab', state.tab);
  for (const id of state.companyId) out.append('client', id);
  for (const type of state.documentType) out.append('type', type);
  if (state.dateFrom) out.set('from', state.dateFrom);
  if (state.dateTo) out.set('to', state.dateTo);
  if (state.amountMin) out.set('min', state.amountMin);
  if (state.amountMax) out.set('max', state.amountMax);
  if (state.clean) out.set('clean', '1');
  if (state.overSla) out.set('overSla', '1');
  if (state.search) out.set('q', state.search);
  if (state.sort) out.set('sort', `${state.sort.key}:${state.sort.dir}`);
  return out;
}

/** The filters the API takes (the tab and sort are separate). Money bounds stay strings. */
export function toQueueFilters(state: QueueViewState): QueueFilters {
  return {
    companyId: state.companyId,
    documentType: state.documentType,
    dateFrom: state.dateFrom || undefined,
    dateTo: state.dateTo || undefined,
    amountMin: state.amountMin || undefined,
    amountMax: state.amountMax || undefined,
    clean: state.clean || undefined,
    overSla: state.overSla || undefined,
    search: state.search || undefined,
  };
}

/** True when any filter (not the tab or sort) narrows the list: drives "Clear filters" and the empty-state wording. */
export function hasActiveFilters(state: QueueViewState): boolean {
  return (
    state.companyId.length > 0 ||
    state.documentType.length > 0 ||
    state.dateFrom !== '' ||
    state.dateTo !== '' ||
    state.amountMin !== '' ||
    state.amountMax !== '' ||
    state.clean ||
    state.overSla ||
    state.search !== ''
  );
}

export function clearedFilters(state: QueueViewState): QueueViewState {
  return {
    ...state,
    companyId: [],
    documentType: [],
    dateFrom: '',
    dateTo: '',
    amountMin: '',
    amountMax: '',
    clean: false,
    overSla: false,
    search: '',
  };
}
