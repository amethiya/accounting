import { GST_SUPPLY_CATEGORIES } from '@books/shared';
import type { GstSupplyCategory } from '@books/shared';
import { useEffect, useState } from 'react';

import { useRateClassifications, useSaveRateClassifications } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { formatPercent } from '../../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, EmptyState, SectionCard, Select, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';

const ROW = 'grid grid-cols-1 gap-2 px-1 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_16rem] sm:items-center sm:gap-4';

/** Card "0 % tax rates" (T-1911 D4): choose Nil rated / Exempt / Non-GST per 0 % rate; one Save for the table. */
export function ClassifyZeroRatesCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useGstTranslation();
  const query = useRateClassifications();
  const save = useSaveRateClassifications();
  const [draft, setDraft] = useState<Record<string, GstSupplyCategory>>({});

  useEffect(() => {
    setDraft({});
  }, [query.data]);

  const items = query.data?.items ?? [];
  const changed = items.filter((row) => draft[row.taxRateId] !== undefined && draft[row.taxRateId] !== row.category);

  async function submit() {
    try {
      await save.mutateAsync({ items: changed.map((row) => ({ taxRateId: row.taxRateId, category: draft[row.taxRateId] ?? null })) });
      toast({ tone: 'success', title: t('gst:settings.saved') });
    } catch {
      // shown through save.error
    }
  }

  return (
    <SectionCard id="zero-rates" className="scroll-mt-24" title={t('gst:settings.zero.title')} description={t('gst:settings.zero.description')}>
      {query.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:settings.zero.title')} />
      ) : items.length === 0 ? (
        <EmptyState variant="inline" title={t('gst:settings.zero.empty')} />
      ) : (
        <div className="flex flex-col gap-3">
          {save.error ? (
            <Alert tone="danger" title={save.error instanceof ApiError ? translateApiError(save.error) : translateApiError(null)} />
          ) : null}
          <div role="table" aria-label={t('gst:settings.zero.title')}>
            <div role="row" className={`${ROW} hidden border-b border-border text-xs font-semibold uppercase tracking-wide text-text-muted sm:grid`}>
              <span role="columnheader">{t('gst:settings.zero.rate')}</span>
              <span role="columnheader" className="text-right">%</span>
              <span role="columnheader">{t('gst:settings.zero.category')}</span>
            </div>
            <div className="divide-y divide-border">
              {items.map((row) => {
                const value = draft[row.taxRateId] ?? row.category ?? undefined;
                return (
                  <div role="row" key={row.taxRateId} className={ROW}>
                    <span role="cell" className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-text">
                      <span className="truncate">{row.name}</span>
                      {row.category === null && draft[row.taxRateId] === undefined ? (
                        <StatusChip tone="info">{t('gst:settings.zero.unclassified')}</StatusChip>
                      ) : null}
                    </span>
                    <span role="cell" className="text-sm tabular-nums text-text-muted sm:text-right">{formatPercent(row.rate)}</span>
                    <span role="cell">
                      <Select
                        aria-label={t('gst:settings.zero.pickLabel', { name: row.name })}
                        disabled={!canEdit}
                        placeholder={enumLabel(t, 'gstSupplyCategory', 'nil_rated')}
                        {...(value !== undefined ? { value } : {})}
                        onValueChange={(next) => {
                          save.reset();
                          setDraft((d) => ({ ...d, [row.taxRateId]: next as GstSupplyCategory }));
                        }}
                        options={GST_SUPPLY_CATEGORIES.map((c) => ({ value: c, label: enumLabel(t, 'gstSupplyCategory', c) }))}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          {canEdit ? (
            <div className="flex justify-end border-t border-border pt-3">
              <Button type="button" loading={save.isPending} disabled={changed.length === 0} onClick={() => void submit()}>
                {t('gst:settings.save')}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
