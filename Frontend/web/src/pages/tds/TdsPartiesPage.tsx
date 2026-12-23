import type { TdsPartyRow } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Users } from 'lucide-react';
import { useMemo } from 'react';

import { TdsPeriodBar, sectionsFor, useSetTdsPartySection, useTdsParties, useTdsPeriod, useTdsSections } from '../../entities/tds/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useTdsTranslation } from '../../shared/i18n/index.js';
import { formatMoney, formatPercent } from '../../shared/lib/money.js';
import { ApiErrorState, DataTable, EmptyState, PageHeader, Select, StatusChip, toast } from '../../shared/ui/index.js';

const NONE = 'none';

/** `/tds/parties` (T-4902): says once per supplier (or customer) what they are paid for; the app then watches the limits. */
export function TdsPartiesPage() {
  const { t } = useTdsTranslation();
  const canEdit = usePermission('tds.edit');
  const { period, setPeriod } = useTdsPeriod();
  const parties = useTdsParties(period.kind, period.taxYear);
  const sections = useTdsSections();
  const save = useSetTdsPartySection();
  const { kind } = period;
  const mutate = save.mutate;
  const saving = save.isPending;

  const columns = useMemo<ColumnDef<TdsPartyRow, unknown>[]>(
    () => [
      {
        id: 'party',
        header: t('tds:col.party'),
        cell: ({ row }) => <span className="font-medium">{row.original.partyName}</span>,
        meta: { mobile: 'title', label: t('tds:col.party') },
      },
      {
        id: 'pan',
        header: t('tds:col.pan'),
        cell: ({ row }) => row.original.pan ?? <StatusChip tone="warning">{t('tds:noPan')}</StatusChip>,
        meta: { mobile: 'subtitle', label: t('tds:col.pan') },
      },
      {
        id: 'section',
        header: t(`tds:parties.section.${kind}`),
        cell: ({ row }) => {
          const party = row.original;
          const offered = sectionsFor(sections.data ?? [], kind, party.pan);
          return (
            <Select
              aria-label={t('tds:parties.sectionFor', { party: party.partyName })}
              className="w-full min-w-64"
              disabled={!canEdit || saving || !sections.data}
              value={party.sectionCode ?? NONE}
              onValueChange={(v) =>
                mutate(
                  { partyId: party.partyId, body: { kind, sectionCode: v === NONE ? null : v } },
                  {
                    onSuccess: () => toast({ tone: 'success', title: t('tds:parties.saved', { party: party.partyName }) }),
                    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
                  },
                )
              }
              options={[{ value: NONE, label: t('tds:parties.notSet') }, ...offered.map((s) => ({ value: s.code, label: `${s.name} (${formatPercent(s.rate)})` }))]}
            />
          );
        },
        meta: { mobile: 'detail', label: t(`tds:parties.section.${kind}`) },
      },
      {
        id: 'total',
        header: t('tds:parties.total'),
        cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.yearTotal)}</span>,
        meta: { kind: 'money', align: 'right', mobile: 'detail', label: t('tds:parties.total') },
      },
    ],
    [t, kind, sections.data, canEdit, saving, mutate],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={Users} title={t('tds:parties.title')} description={t(`tds:parties.description.${kind}`)} />
      <TdsPeriodBar period={period} onChange={setPeriod} yearOnly />
      {parties.isError || sections.isError ? (
        <ApiErrorState error={parties.error ?? sections.error} onRetry={() => void Promise.all([parties.refetch(), sections.refetch()])} what={t('tds:parties.what')} />
      ) : (
        <DataTable
          columns={columns}
          data={parties.data ?? []}
          loading={parties.isPending}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(r) => r.partyId}
          emptyState={<EmptyState icon={Users} title={t('tds:parties.empty')} description={t(`tds:parties.emptyHint.${kind}`)} />}
        />
      )}
    </div>
  );
}
