import { GROUP_REPORT_KINDS } from '@books/shared';
import type { GroupReportKind } from '@books/shared';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useAccountingSettings } from '../../entities/accounting-book/index.js';
import { useCompanyGroups, useDeleteCompanyGroup, useGroupReport } from '../../entities/company-group/index.js';
import { GroupAdjustments } from '../../features/group-adjustments/index.js';
import { ReportFilterBar, ReportRangePicker, useReportRange, type DateRange } from '../../features/pick-report-range/index.js';
import { translateApiError, useGroupReportsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, ConfirmDialog, PageHeader, Skeleton, TabNav, TabNavItem, toast } from '../../shared/ui/index.js';
import { GroupStatement } from '../../widgets/group-statement/index.js';

const VIEWS = [...GROUP_REPORT_KINDS, 'adjustments'] as const;

/** `/group-reports/:id` (M25): combined statements of a group and its adjustments. View and dates live in the URL. */
export function GroupReportPage() {
  const { t } = useGroupReportsTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const view = VIEWS.find((v) => v === params.get('view')) ?? 'profit_and_loss';
  const groups = useCompanyGroups();
  const group = groups.data?.groups.find((g) => g.id === id);
  const settings = useAccountingSettings();
  const startMonth = settings.data?.financialYearStartMonth ?? 4;
  const { range, setRange, today } = useReportRange('thisFy', startMonth);
  const remove = useDeleteCompanyGroup();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const viewLink = (next: string) => {
    const out = new URLSearchParams(params);
    out.set('view', next);
    return `?${out.toString()}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Building2}
        title={group?.name ?? t('groupReports:page.title')}
        description={group?.companies.map((c) => c.name ?? t('groupReports:list.noAccess')).join(', ') ?? ''}
        breadcrumbs={
          <Link to="/group-reports" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            {t('groupReports:page.title')}
          </Link>
        }
        secondaryActions={
          group ? (
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(true)}>
              {t('groupReports:delete.action')}
            </Button>
          ) : null
        }
        primaryAction={
          group ? (
            <Button asChild variant="secondary">
              <Link to={`/group-reports/${id}/edit`}>{t('common:actions.edit')}</Link>
            </Button>
          ) : null
        }
        tabs={
          <nav aria-label={t('groupReports:tab.label')}>
            <TabNav>
              {VIEWS.map((v) => (
                <TabNavItem key={v} asChild active={v === view}>
                  <Link to={viewLink(v)}>{t(`groupReports:tab.${v}`)}</Link>
                </TabNavItem>
              ))}
            </TabNav>
          </nav>
        }
      />
      {view === 'adjustments' ? (
        <GroupAdjustments groupId={id} defaultDate={range.dateTo} />
      ) : (
        <>
          <ReportFilterBar summary={view === 'profit_and_loss' ? `${formatDate(range.dateFrom)} - ${formatDate(range.dateTo)}` : formatDate(range.dateTo)}>
            <ReportRangePicker range={range} onChange={setRange} today={today} startMonth={startMonth} single={view !== 'profit_and_loss'} />
          </ReportFilterBar>
          <Statement id={id} kind={view} range={range} />
        </>
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('groupReports:delete.title', { name: group?.name ?? '' })}
        description={t('groupReports:delete.body')}
        confirmLabel={t('groupReports:delete.action')}
        tone="danger"
        onConfirm={async () => {
          try {
            await remove.mutateAsync(id);
            toast({ tone: 'success', title: t('groupReports:delete.done') });
            void navigate('/group-reports');
          } catch (error) {
            toast({ tone: 'danger', title: translateApiError(error) });
            setDeleteOpen(false);
          }
        }}
      />
    </div>
  );
}

function Statement({ id, kind, range }: { id: string; kind: GroupReportKind; range: DateRange }) {
  const { t } = useGroupReportsTranslation();
  const query = useGroupReport(id, { kind, dateFrom: range.dateFrom, dateTo: range.dateTo });
  if (query.isPending) return <Skeleton className="h-64 w-full" />;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('groupReports:report.what')} />;
  return <GroupStatement report={query.data} />;
}
