import { useEffect, useMemo, useState } from 'react';

import { useSaveUnitMappings, useUnitMappings, useUqcCodes } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { enumLabel, translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Alert, ApiErrorState, Button, Combobox, EmptyState, SectionCard, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';

const ROW = 'grid grid-cols-1 gap-2 px-1 py-3 sm:grid-cols-[8rem_8rem_minmax(0,1fr)_9rem] sm:items-center sm:gap-4';
type Source = 'mapping' | 'code' | 'alias' | 'fallback';
const MAPPED: Source = 'mapping';
const TONE = { mapping: 'success', code: 'neutral', alias: 'info', fallback: 'warning' } as const;

/** Card "Units and UQC" (T-1911 D4): map each unit in use to a UQC; "Apply suggestions" fills the recognised ones. */
export function MapUnitsToUqcCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useGstTranslation();
  const query = useUnitMappings();
  const codes = useUqcCodes();
  const save = useSaveUnitMappings();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setDraft({});
    setApplied(false);
  }, [query.data]);

  const options = useMemo(
    () => (codes.data?.items ?? []).map((c) => ({ value: c.code, label: `${c.code} · ${c.description}` })),
    [codes.data],
  );
  const items = query.data?.items ?? [];
  const changed = items.filter((row) => draft[row.unit] !== undefined && draft[row.unit] !== row.uqc);
  const suggestible = items.filter((row) => row.uqc === null && (row.source === 'code' || row.source === 'alias') && draft[row.unit] === undefined);

  function applySuggestions() {
    save.reset();
    setDraft((d) => {
      const next = { ...d };
      for (const row of suggestible) next[row.unit] = row.suggestedUqc;
      return next;
    });
    setApplied(true);
  }

  async function submit() {
    try {
      await save.mutateAsync({ items: changed.map((row) => ({ unit: row.unit, uqc: draft[row.unit] ?? null })) });
      toast({ tone: 'success', title: t('gst:settings.saved') });
    } catch {
      // shown through save.error
    }
  }

  return (
    <SectionCard
      id="units"
      className="scroll-mt-24"
      title={t('gst:settings.units.title')}
      description={t('gst:settings.units.description')}
      actions={
        canEdit && items.length > 0 ? (
          <Button type="button" size="sm" variant="outline" disabled={suggestible.length === 0} onClick={applySuggestions}>
            {t('gst:settings.apply')}
          </Button>
        ) : null
      }
    >
      {query.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:settings.units.title')} />
      ) : items.length === 0 ? (
        <EmptyState variant="inline" title={t('gst:settings.units.empty')} />
      ) : (
        <div className="flex flex-col gap-3">
          {save.error ? (
            <Alert tone="danger" title={save.error instanceof ApiError ? translateApiError(save.error) : translateApiError(null)} />
          ) : null}
          {applied ? <p className="text-sm text-text-muted" aria-live="polite">{t('gst:settings.applied')}</p> : null}
          <div role="table" aria-label={t('gst:settings.units.title')}>
            <div role="row" className={`${ROW} hidden border-b border-border text-xs font-semibold uppercase tracking-wide text-text-muted sm:grid`}>
              <span role="columnheader">{t('gst:settings.units.unit')}</span>
              <span role="columnheader" className="text-right">{t('gst:settings.units.items')}</span>
              <span role="columnheader">{t('gst:settings.units.uqc')}</span>
              <span role="columnheader">{t('gst:settings.units.source')}</span>
            </div>
            <div className="divide-y divide-border">
              {items.map((row) => {
                const chosen = draft[row.unit] ?? row.uqc ?? row.effectiveUqc;
                const source: Source = draft[row.unit] === undefined ? row.source : MAPPED;
                return (
                  <div role="row" key={row.unit} className={ROW}>
                    <span role="cell" className="text-sm font-medium text-text">{row.unit}</span>
                    <span role="cell" className="text-sm tabular-nums text-text-muted sm:text-right">{row.itemCount}</span>
                    <span role="cell">
                      <Combobox
                        aria-label={t('gst:settings.units.pickLabel', { unit: row.unit })}
                        options={options}
                        value={chosen}
                        placeholder={`${row.effectiveUqc} · ${t('gst:settings.units.search')}`}
                        emptyText={t('gst:settings.units.none')}
                        disabled={!canEdit}
                        onValueChange={(next) => {
                          if (next === null) return;
                          save.reset();
                          setDraft((d) => ({ ...d, [row.unit]: next }));
                        }}
                      />
                    </span>
                    <span role="cell">
                      <StatusChip tone={TONE[source]}>{enumLabel(t, 'gstUqcSource', source)}</StatusChip>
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
