import { REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { QueueSummaryView } from '@books/shared';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { ClientsPicker } from './ClientsPicker.js';
import { clearedFilters } from '../../../entities/review-queue/index.js';
import type { QueueViewState } from '../../../entities/review-queue/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { usePickedOptions } from '../../../shared/hooks/usePickedOptions.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { DecimalField, TableToolbar } from '../../../shared/ui/index.js';
import type { FilterField } from '../../../shared/ui/index.js';

export interface ReviewQueueFiltersHandle {
  focusSearch: () => void;
}

export interface ReviewQueueFiltersProps {
  state: QueueViewState;
  onChange: (next: QueueViewState) => void;
  /** The summary, for the types that currently have something waiting. */
  summary: QueueSummaryView | undefined;
  /** Names of clients seen so far (loaded rows), to name a client that came from the address bar. */
  knownClients: ReadonlyMap<string, string>;
}

const list = (value: string | null | undefined) => (value ? value.split(',') : []);

/** Search and filters of the review inbox (T-1102 D3). All of it lives in the address bar; the page owns the state. */
export const ReviewQueueFilters = forwardRef<ReviewQueueFiltersHandle, ReviewQueueFiltersProps>(function ReviewQueueFilters(
  { state, onChange, summary, knownClients },
  ref,
) {
  const { t } = useReviewTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focusSearch: () => searchRef.current?.focus() }), []);

  // Typing shows at once; the address (and the request) follow after a pause.
  const [searchDraft, setSearchDraft] = useState(state.search);
  const debouncedSearch = useDebouncedValue(searchDraft.trim(), 300);
  const latest = useRef({ state, onChange });
  latest.current = { state, onChange };
  useEffect(() => setSearchDraft(state.search), [state.search]);
  useEffect(() => {
    const next = debouncedSearch.length >= 2 ? debouncedSearch : '';
    const { state: now, onChange: change } = latest.current;
    if (next !== now.search) change({ ...now, search: next });
  }, [debouncedSearch]);

  const clients = usePickedOptions((id) => ({ id, name: knownClients.get(id) ?? t('review:inbox.filter.clientUnknown') }));
  const types = new Set<string>([
    ...REVIEW_DOCUMENT_TYPES.filter((type) => type.reviewable && type.available).map((type) => type.key),
    ...(summary?.byType ?? []).map((type) => type.documentType),
    ...state.documentType,
  ]);

  const amount = (name: 'amountMin' | 'amountMax'): FilterField => ({
    type: 'custom',
    name,
    label: t(`review:inbox.filter.${name}`),
    format: formatMoney,
    render: ({ id, value, onChange: pick }) => (
      <DecimalField id={id} value={value ?? ''} onChange={(next) => pick(next || null)} maxDp={2} padTo={2} prefix="₹" preview={() => null} />
    ),
  });

  const filterFields: FilterField[] = [
    {
      type: 'custom',
      name: 'companyId',
      label: t('review:inbox.filter.client'),
      format: (ids) =>
        list(ids)
          .map((id) => clients.find(id)?.name)
          .join(', '),
      render: ({ id, value, onChange: pick }) => (
        <ClientsPicker
          id={id}
          value={list(value)}
          nameOf={(client) => clients.find(client)?.name ?? ''}
          onPicked={clients.remember}
          onChange={(ids) => pick(ids.join(',') || null)}
        />
      ),
    },
    {
      type: 'multiselect',
      name: 'documentType',
      label: t('review:inbox.filter.type'),
      placeholder: t('review:inbox.filter.typePlaceholder'),
      options: [...types].map((value) => ({ value, label: enumLabel(t, 'reviewDocumentType', value as never) })),
    },
    { type: 'daterange', label: t('review:inbox.filter.dateRange'), from: 'dateFrom', to: 'dateTo' },
    amount('amountMin'),
    amount('amountMax'),
    { type: 'checkbox', name: 'clean', label: t('review:inbox.filter.clean') },
    { type: 'checkbox', name: 'overSla', label: t('review:inbox.filter.overSla') },
  ];

  const inUse = {
    companyId: state.companyId.join(','),
    documentType: state.documentType.join(','),
    dateFrom: state.dateFrom,
    dateTo: state.dateTo,
    amountMin: state.amountMin,
    amountMax: state.amountMax,
    clean: state.clean ? 'true' : '',
    overSla: state.overSla ? 'true' : '',
  };

  return (
    <section aria-label={t('review:inbox.filter.label')}>
      <TableToolbar
        search={{
          value: searchDraft,
          onChange: setSearchDraft,
          placeholder: t('review:inbox.filter.searchPlaceholder'),
          label: t('review:inbox.filter.search'),
          inputRef: searchRef,
        }}
        filters={{
          fields: filterFields,
          values: inUse,
          onApply: (values) => {
            const next = { ...inUse, ...values };
            onChange({
              ...state,
              companyId: list(next.companyId),
              documentType: list(next.documentType),
              dateFrom: next.dateFrom ?? '',
              dateTo: next.dateTo ?? '',
              amountMin: next.amountMin ?? '',
              amountMax: next.amountMax ?? '',
              clean: next.clean === 'true',
              overSla: next.overSla === 'true',
            });
          },
          onClear: () => onChange(clearedFilters(state)),
        }}
      />
    </section>
  );
});
