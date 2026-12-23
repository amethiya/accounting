import type { ItrPackInfo, ItrPackSection } from '@books/shared';
import { FileSpreadsheet, HelpCircle } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';

import { useReportUrl } from './useReportUrl.js';
import { useFinancialYears } from '../../entities/accounting-book/index.js';
import { LedgerMultiSelect, chosenPackSections, useItrPackInfo } from '../../entities/report/index.js';
import { ExportItrPackButton } from '../../features/export-itr-pack/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime, todayIso } from '../../shared/lib/dates.js';
import {
  Alert,
  ApiErrorState,
  Button,
  CardGridSkeleton,
  EmptyState,
  FadeIn,
  FormField,
  PageHeader,
  SectionCard,
  Select,
  StatusChip,
  Tooltip,
} from '../../shared/ui/index.js';
import { ItrPackSections } from '../../widgets/itr-pack-sections/index.js';

const YEAR_PARAM = 'financialYearId';

/** `/reports/itr-pack` (T-2012 D3): pick a year, see what the workbook will hold, download it. */
export function ItrPackPage() {
  const { t } = useAppTranslation('reports');
  const { params, update } = useReportUrl();
  const years = useFinancialYears();
  const list = years.data ?? [];
  const today = todayIso();
  // The latest closed year, else the year that ended last, else the newest one.
  const fallback = list.find((y) => y.status === 'closed') ?? list.find((y) => y.endDate < today) ?? list[0];
  const year = list.find((y) => y.id === params.get(YEAR_PARAM)) ?? fallback;
  const info = useItrPackInfo(year?.id ?? '');

  const closedLine = year?.closing ? t('itrPack.finalBanner', { date: formatDate(year.closing.closedAt), name: year.closing.closedByName }) : t('itrPack.final');
  const header = <PageHeader icon={FileSpreadsheet} title={t('itrPack.title')} description={t('itrPack.description')} />;

  if (years.isError) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <ApiErrorState error={years.error} onRetry={() => void years.refetch()} what={t('itrPack.what')} />
      </div>
    );
  }
  if (!years.isPending && !year) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <EmptyState icon={FileSpreadsheet} title={t('itrPack.noYear')} description={t('itrPack.noYearHint')} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {header}
      <div className="flex flex-wrap items-end gap-3">
        <FormField label={t('itrPack.year')} className="w-48">
          <Select
            options={list.map((y) => ({ value: y.id, label: y.label }))}
            value={year?.id ?? ''}
            onValueChange={(id) => update((next) => next.set(YEAR_PARAM, id))}
          />
        </FormField>
        {info.data ? <StatusChip tone="neutral">{t('itrPack.assessmentYear', { year: info.data.assessmentYear })}</StatusChip> : null}
      </div>
      {info.isError ? (
        <ApiErrorState error={info.error} onRetry={() => void info.refetch()} what={t('itrPack.what')} />
      ) : !info.data || !year ? (
        <CardGridSkeleton count={6} />
      ) : (
        // Another year starts from every sheet and the suggested ledgers.
        <PackBody key={info.data.financialYear.id} info={info.data} closedLine={closedLine} />
      )}
    </div>
  );
}

function PackBody({ info, closedLine }: { info: ItrPackInfo; closedLine: string }) {
  const { t } = useAppTranslation('reports');
  const canApprove = usePermission('accounting.approve');
  const [unticked, setUnticked] = useState<ReadonlySet<ItrPackSection>>(() => new Set());
  const [ledgerIds, setLedgerIds] = useState<string[] | null>(null);
  const hintId = useId();
  const pickerId = useId();

  const suggested = info.interestLedgers.filter((l) => l.selected).map((l) => l.id);
  const ledgers = ledgerIds ?? suggested;
  const interestTicked = info.sections.some((s) => s.key === 'interest_charges' && s.available) && !unticked.has('interest_charges');
  // With no ledger chosen there is nothing to put on the interest sheet.
  const chosen = chosenPackSections(info, unticked).filter((key) => key !== 'interest_charges' || ledgers.length > 0);
  const nothing = chosen.every((key) => key === 'cover');

  return (
    <FadeIn className="flex flex-col gap-5">
      {info.provisional ? (
        <Alert
          tone="warning"
          title={t('itrPack.provisionalBanner')}
          description={
            <>
              {t('itrPack.provisionalHint')}{' '}
              {canApprove ? (
                <Link to={`/accounting/year-end/${info.financialYear.id}`} className="font-medium text-primary underline underline-offset-2">
                  {t('itrPack.closeYear')}
                </Link>
              ) : null}
            </>
          }
        />
      ) : (
        <Alert tone="success" title={closedLine} />
      )}

      <section aria-labelledby="itr-sheets" className="flex flex-col gap-3">
        <h2 id="itr-sheets" className="text-base font-semibold text-text">
          {t('itrPack.sheetsTitle')}
        </h2>
        <ItrPackSections
          sections={info.sections}
          chosen={chosen}
          onToggle={(key, on) => {
            setUnticked((prev) => {
              const next = new Set(prev);
              if (on) next.delete(key);
              else next.add(key);
              return next;
            });
            // Ticking the interest sheet again after removing every ledger brings the suggested ones back.
            if (on && key === 'interest_charges' && ledgers.length === 0) setLedgerIds(null);
          }}
        />
      </section>

      {interestTicked ? (
        <SectionCard
          title={t('itrPack.interestTitle')}
          description={t('itrPack.interestHint')}
          actions={
            <>
              <Tooltip content={t('itrPack.interestWhy')}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <HelpCircle aria-hidden="true" className="h-4 w-4" />
                  {t('itrPack.interestWhyLabel')}
                </button>
              </Tooltip>
              {ledgerIds ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => setLedgerIds(null)}>
                  {t('ledgerSelect.reset')}
                </Button>
              ) : null}
            </>
          }
        >
          <LedgerMultiSelect id={pickerId} label={t('itrPack.interestTitle')} ledgers={info.interestLedgers} selected={ledgers} onChange={setLedgerIds} />
          {ledgers.length === 0 ? (
            <p role="status" className="mt-2 text-sm text-text-muted">
              {t('itrPack.interestNone')}
            </p>
          ) : null}
        </SectionCard>
      ) : null}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-surface px-4 py-3 shadow-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
        <ExportItrPackButton
          info={info}
          sections={chosen}
          interestLedgerIds={ledgerIds && ledgerIds.length > 0 ? ledgerIds : undefined}
          disabled={nothing}
          describedBy={nothing ? hintId : undefined}
        />
        {nothing ? (
          <p id={hintId} role="status" className="text-sm text-text-muted">
            {t('itrPack.pickOne')}
          </p>
        ) : null}
      </div>

      <SectionCard title={t('itrPack.recentTitle')}>
        {info.exports.length === 0 ? (
          <p className="text-sm text-text-muted">{t('itrPack.recentEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {info.exports.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                <span className="min-w-0">
                  <span className="tabular-nums text-text">{formatDateTime(row.exportedAt)}</span> <span className="text-text-muted">{row.exportedByName}</span>
                </span>
                <StatusChip tone={row.provisional ? 'warning' : 'success'}>{t(row.provisional ? 'itrPack.provisional' : 'itrPack.final')}</StatusChip>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </FadeIn>
  );
}
