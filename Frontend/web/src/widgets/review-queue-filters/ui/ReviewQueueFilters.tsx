import { REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { QueueSummaryView } from '@books/shared';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';

import { clearedFilters, useReviewQueueClients } from '../../../entities/review-queue/index.js';
import type { QueueViewState } from '../../../entities/review-queue/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Checkbox, Combobox, DateRangePicker, DecimalField, FilterBar } from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const between = (from: string, to: string) => `${from} – ${to}`.trim();

export interface ReviewQueueFiltersHandle {
  focusSearch: () => void;
}

export interface ReviewQueueFiltersProps {
  state: QueueViewState;
  onChange: (next: QueueViewState) => void;
  /** The summary, for the types that currently have something waiting. */
  summary: QueueSummaryView | undefined;
  /** Names of clients seen so far (loaded rows), to label a client chip that came from the URL. */
  knownClients: ReadonlyMap<string, string>;
}

/**
 * The inbox's filter bar (T-1102 D3): client (server search, never the full list), type, document
 * date range, amount range, clean only, over SLA, and search. All of it is the URL state the page
 * hands in; typing in a box commits after a short pause, and every other control commits at once.
 */
export const ReviewQueueFilters = forwardRef<ReviewQueueFiltersHandle, ReviewQueueFiltersProps>(function ReviewQueueFilters(
  { state, onChange, summary, knownClients },
  ref,
) {
  const { t } = useReviewTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focusSearch: () => searchRef.current?.focus() }), []);

  // Local drafts so typing feels instant; the URL (and the request) follow after a pause.
  const [searchDraft, setSearchDraft] = useState(state.search);
  const [min, setMin] = useState(state.amountMin);
  const [max, setMax] = useState(state.amountMax);
  const [clientSearch, setClientSearch] = useState('');
  const [pickedNames, setPickedNames] = useState<Map<string, string>>(new Map());
  const debouncedSearch = useDebouncedValue(searchDraft.trim(), 300);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => setSearchDraft(state.search), [state.search]);
  useEffect(() => setMin(state.amountMin), [state.amountMin]);
  useEffect(() => setMax(state.amountMax), [state.amountMax]);
  useEffect(() => {
    const next = debouncedSearch.length >= 2 ? debouncedSearch : '';
    if (next !== stateRef.current.search) onChangeRef.current({ ...stateRef.current, search: next });
  }, [debouncedSearch]);

  const clients = useReviewQueueClients(useDebouncedValue(clientSearch, 250), true);
  const clientOptions = useMemo(
    () =>
      (clients.data?.data ?? [])
        .filter((c) => !state.companyId.includes(c.company.id))
        .map((c) => ({
          value: c.company.id,
          label: c.company.name,
          hint: t('review:inbox.filter.clientWaiting', { count: c.submittedCount }),
        })),
    [clients.data, state.companyId, t],
  );
  const clientLabel = (companyId: string) =>
    pickedNames.get(companyId) ?? knownClients.get(companyId) ?? clients.data?.data.find((c) => c.company.id === companyId)?.company.name ?? t('review:inbox.filter.clientUnknown');

  const typeKeys = useMemo(() => {
    const keys = new Set<string>(REVIEW_DOCUMENT_TYPES.filter((d) => d.reviewable && d.available).map((d) => d.key));
    for (const b of summary?.byType ?? []) keys.add(b.documentType);
    return [...keys];
  }, [summary]);
  const typeLabel = (key: string) => enumLabel(t, 'reviewDocumentType', key as never);
  const typeOptions = typeKeys.filter((k) => !state.documentType.includes(k)).map((k) => ({ value: k, label: typeLabel(k) }));

  function commitAmount(nextMin: string, nextMax: string) {
    if (nextMin !== state.amountMin || nextMax !== state.amountMax) onChange({ ...state, amountMin: nextMin, amountMax: nextMax });
  }

  const chips: FilterChip[] = [
    ...state.companyId.map((companyId) => ({
      key: companyId,
      label: clientLabel(companyId),
      onRemove: () => onChange({ ...state, companyId: state.companyId.filter((c) => c !== companyId) }),
    })),
    ...state.documentType.map((type) => ({
      key: type,
      label: typeLabel(type),
      onRemove: () => onChange({ ...state, documentType: state.documentType.filter((x) => x !== type) }),
    })),
    ...(state.dateFrom || state.dateTo
      ? [{ key: 'dates', label: between(state.dateFrom && formatDate(state.dateFrom), state.dateTo && formatDate(state.dateTo)), onRemove: () => onChange({ ...state, dateFrom: '', dateTo: '' }) }]
      : []),
    ...(state.amountMin || state.amountMax
      ? [{ key: 'amount', label: between(state.amountMin && formatMoney(state.amountMin), state.amountMax && formatMoney(state.amountMax)), onRemove: () => onChange({ ...state, amountMin: '', amountMax: '' }) }]
      : []),
  ];

  return (
    <section aria-label={t('review:inbox.filter.label')}>
      <FilterBar
        search={{
          value: searchDraft,
          onChange: setSearchDraft,
          placeholder: t('review:inbox.filter.searchPlaceholder'),
          label: t('review:inbox.filter.search'),
          inputRef: searchRef,
        }}
        chips={chips}
        onClearAll={() => onChange(clearedFilters(state))}
        quick={
          <div className="flex flex-wrap items-center gap-4 px-2">
            <Checkbox label={t('review:inbox.filter.clean')} checked={state.clean} onChange={(e) => onChange({ ...state, clean: e.target.checked })} />
            <Checkbox label={t('review:inbox.filter.overSla')} checked={state.overSla} onChange={(e) => onChange({ ...state, overSla: e.target.checked })} />
          </div>
        }
      >
        <Combobox
          aria-label={t('review:inbox.filter.client')}
          options={clientOptions}
          value={null}
          onValueChange={(next) => {
            if (!next) return;
            const picked = clients.data?.data.find((c) => c.company.id === next);
            if (picked) setPickedNames((prev) => new Map(prev).set(next, picked.company.name));
            onChange({ ...state, companyId: [...state.companyId, next] });
            setClientSearch('');
          }}
          onSearchChange={setClientSearch}
          loading={clients.isFetching}
          placeholder={t('review:inbox.filter.clientPlaceholder')}
          emptyText={t('review:inbox.filter.clientEmpty')}
        />
        <Combobox
          aria-label={t('review:inbox.filter.type')}
          options={typeOptions}
          value={null}
          onValueChange={(next) => next && onChange({ ...state, documentType: [...state.documentType, next] })}
          placeholder={t('review:inbox.filter.typePlaceholder')}
          emptyText={t('review:inbox.filter.typeEmpty')}
        />
        <DateRangePicker
          label={t('review:inbox.filter.dateRange')}
          from={state.dateFrom || null}
          to={state.dateTo || null}
          onChange={(range) => onChange({ ...state, dateFrom: range.from ?? '', dateTo: range.to ?? '' })}
        />
        <div role="group" aria-label={t('review:inbox.filter.amountRange')} className="flex items-center gap-2">
          <DecimalField
            value={min}
            onChange={setMin}
            onBlur={() => commitAmount(min, max)}
            maxDp={2}
            padTo={2}
            prefix="₹"
            preview={() => null}
            placeholder={t('review:inbox.filter.amountMin')}
            aria-label={t('review:inbox.filter.amountMin')}
          />
          <span aria-hidden="true" className="text-text-subtle">
            –
          </span>
          <DecimalField
            value={max}
            onChange={setMax}
            onBlur={() => commitAmount(min, max)}
            maxDp={2}
            padTo={2}
            prefix="₹"
            preview={() => null}
            placeholder={t('review:inbox.filter.amountMax')}
            aria-label={t('review:inbox.filter.amountMax')}
          />
        </div>
      </FilterBar>
    </section>
  );
});
