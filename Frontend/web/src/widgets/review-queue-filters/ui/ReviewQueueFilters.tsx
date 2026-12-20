import { REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { QueueSummaryView } from '@books/shared';
import { X } from 'lucide-react';
import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';

import { clearedFilters, hasActiveFilters, useReviewQueueClients } from '../../../entities/review-queue/index.js';
import type { QueueViewState } from '../../../entities/review-queue/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, Checkbox, Combobox, DecimalField, Input, Label, SearchInput } from '../../../shared/ui/index.js';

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

function Chip({ label, removeLabel, onRemove }: { label: string; removeLabel: string; onRemove: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-surface-muted py-0.5 pl-2.5 pr-1 text-xs text-text">
      <span className="truncate">{label}</span>
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        className="rounded-full p-0.5 text-text-muted hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </span>
  );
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
  const id = useId();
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

  const active = hasActiveFilters(state);

  return (
    <section aria-label={t('review:inbox.filter.label')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-client`}>{t('review:inbox.filter.client')}</Label>
          <Combobox
            id={`${id}-client`}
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
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-type`}>{t('review:inbox.filter.type')}</Label>
          <Combobox
            id={`${id}-type`}
            options={typeOptions}
            value={null}
            onValueChange={(next) => next && onChange({ ...state, documentType: [...state.documentType, next] })}
            placeholder={t('review:inbox.filter.typePlaceholder')}
            emptyText={t('review:inbox.filter.typeEmpty')}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-from`}>{t('review:inbox.filter.dateRange')}</Label>
          <div className="flex min-w-0 items-center gap-2">
            <Input
              id={`${id}-from`}
              type="date"
              value={state.dateFrom}
              max={state.dateTo || undefined}
              className="min-w-0"
              aria-label={t('review:inbox.filter.dateFrom')}
              onChange={(e) => onChange({ ...state, dateFrom: e.target.value })}
            />
            <span aria-hidden="true" className="text-text-subtle">
              –
            </span>
            <Input
              type="date"
              value={state.dateTo}
              min={state.dateFrom || undefined}
              className="min-w-0"
              aria-label={t('review:inbox.filter.dateTo')}
              onChange={(e) => onChange({ ...state, dateTo: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-min`}>{t('review:inbox.filter.amountRange')}</Label>
          <div className="flex items-center gap-2">
            <DecimalField
              id={`${id}-min`}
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
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchInput
          ref={searchRef}
          value={searchDraft}
          onChange={setSearchDraft}
          placeholder={t('review:inbox.filter.searchPlaceholder')}
          aria-label={t('review:inbox.filter.search')}
          className="w-full sm:w-72"
        />
        <Checkbox label={t('review:inbox.filter.clean')} checked={state.clean} onChange={(e) => onChange({ ...state, clean: e.target.checked })} />
        <Checkbox label={t('review:inbox.filter.overSla')} checked={state.overSla} onChange={(e) => onChange({ ...state, overSla: e.target.checked })} />
        {active ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(clearedFilters(state))}>
            {t('common:actions.clearFilters')}
          </Button>
        ) : null}
      </div>

      {state.companyId.length > 0 || state.documentType.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('review:inbox.filter.active')}>
          {state.companyId.map((companyId) => (
            <li key={companyId}>
              <Chip
                label={clientLabel(companyId)}
                removeLabel={t('review:inbox.filter.remove', { name: clientLabel(companyId) })}
                onRemove={() => onChange({ ...state, companyId: state.companyId.filter((c) => c !== companyId) })}
              />
            </li>
          ))}
          {state.documentType.map((type) => (
            <li key={type}>
              <Chip
                label={typeLabel(type)}
                removeLabel={t('review:inbox.filter.remove', { name: typeLabel(type) })}
                onRemove={() => onChange({ ...state, documentType: state.documentType.filter((x) => x !== type) })}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
});
