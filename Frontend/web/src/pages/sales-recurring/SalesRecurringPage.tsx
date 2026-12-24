import type { RecurringProfileDetail, RecurringProfileView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';

import { newScheduleState, scheduleStateFrom, validateSchedule } from '../../entities/recurring-schedule/index.js';
import type { ScheduleState } from '../../entities/recurring-schedule/index.js';
import {
  INVOICES_PATH,
  RECURRING_PATH,
  RecurringStatusChip,
  SalesStatusChip,
  DocumentNumber,
  DocumentSummaryCard,
  invoicePath,
  recurringPath,
  serverFormErrors,
  templateSeedFrom,
  useInvalidateSales,
  useRecurringProfile,
  useRecurringTemplateRefs,
  useSalesDefaults,
} from '../../entities/sales-document/index.js';
import type { FormErrors, SalesTemplateHandle } from '../../entities/sales-document/index.js';
import { RecurringProfileActions } from '../../features/manage-recurring-profile/index.js';
import { ApiError } from '../../shared/api/client.js';
import { createRecurringProfile, updateRecurringProfile } from '../../shared/api/sales.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { i18n, translateApiError, useFieldErrorText, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, FadeIn, FormActions, FormSection, Input, PageContainer, PageHeader, PageSkeleton, SectionCard, toast } from '../../shared/ui/index.js';
import { RecurringScheduleForm } from '../../widgets/recurring-schedule-form/index.js';
import { SalesDocumentEntry } from '../../widgets/sales-document-entry/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ArrivalState {
  created?: boolean | undefined;
  generated?: Array<{ id: string; date: string }> | undefined;
}

/**
 * `/sales/recurring/new` and `/sales/recurring/:id` (T-1313 D4-D6). A new profile and an existing one share the form:
 * a name, the invoice template (the invoice entry form in `template` mode, with "Due in N days" instead of dates) and
 * the schedule. An existing profile adds its status, actions, the pause banner and the recent drafts. Creating and
 * running need the Recurring feature on; the view always opens.
 */
export function SalesRecurringPage() {
  const { id } = useParams();
  return id ? <ViewProfile id={id} /> : <NewProfileGate />;
}

function NewProfileGate() {
  const defaults = useSalesDefaults();
  const canCreate = usePermission('sales.create');
  if (defaults.isLoading) return <PageSkeleton variant="form" />;
  if (!defaults.data?.features.recurringInvoices || !canCreate) return <Navigate to={INVOICES_PATH} replace />;
  return (
    <PageContainer>
      <BackLink />
      <PageHeaderNew />
      <ProfileForm profile={null} />
    </PageContainer>
  );
}

function BackLink() {
  const { t } = useSalesTranslation();
  return (
    <Link to={RECURRING_PATH} className={`${BACK_CLASS} max-md:hidden`}>
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t('sales:recurring.back')}
    </Link>
  );
}

function PageHeaderNew() {
  const { t } = useSalesTranslation();
  return <PageHeader title={t('sales:recurring.title.new')} description={t('sales:recurring.description.new')} />;
}

function ViewProfile({ id }: { id: string }) {
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const query = useRecurringProfile(id);
  const profile = query.data;
  const [generated, setGenerated] = useState<Array<{ id: string; date: string }> | null>(null);
  const shownGenerated = generated ?? arrival.generated ?? null;
  usePageCrumb(profile?.name);

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:recurring.what')} />;
  if (!profile) {
    return (
      <PageContainer>
        <PageSkeleton variant="detail" />
      </PageContainer>
    );
  }

  return (
    <FadeIn>
    <PageContainer>
      <BackLink />
      <PageHeader
        title={profile.name}
        description={t('sales:recurring.generatedCount', { count: profile.generatedCount })}
        meta={<RecurringStatusChip status={profile.status} pausedReason={profile.pausedReason} showReason={false} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RecurringProfileActions profile={profile} onChanged={() => void query.refetch()} onRan={setGenerated} onOpenDraft={(path) => void navigate(path)} />
          </div>
        }
      />
      {arrival.created ? <Alert tone="success" title={t('sales:recurring.created')} /> : null}
      <PausedBanner profile={profile} />
      {shownGenerated && shownGenerated.length > 0 ? (
        <Alert
          tone="success"
          title={t('sales:recurring.ranBanner', { count: shownGenerated.length })}
          description={
            <span className="flex flex-wrap gap-x-3">
              {shownGenerated.map((g) => (
                <Link key={g.id} to={invoicePath(g.id)} className={LINK_CLASS}>
                  {formatDate(g.date)}
                </Link>
              ))}
            </span>
          }
        />
      ) : null}
      <DocumentSummaryCard
        party={{ name: profile.customer.name }}
        facts={[
          { label: t('sales:recurring.field.nextRun'), value: <span className="tabular-nums">{profile.nextRunDate ? formatDate(profile.nextRunDate) : '—'}</span> },
          { label: t('sales:recurring.field.lastRun'), value: <span className="tabular-nums">{profile.lastRunAt ? formatDateTime(profile.lastRunAt) : '—'}</span> },
          { label: t('sales:recurring.field.owner'), value: profile.owner.name },
        ]}
        amount={formatMoney(profile.templateTotals.grandTotal)}
        settlement={<span className="text-sm text-text-muted">{t('sales:recurring.field.templateTotal')}</span>}
      />
      <ProfileForm key={`${profile.id}-${profile.version}`} profile={profile} onSaved={() => void query.refetch()} />
      <RecentInvoices profile={profile} />
    </PageContainer>
    </FadeIn>
  );
}

/** Where the cause of a failed run lives: the item, customer or tax rate the code names, when it names one. */
function failureTarget(code: string): string | null {
  if (code === 'SALES_ITEM_INVALID') return '/inventory/stock';
  if (code === 'SALES_CUSTOMER_INVALID') return '/masters/parties';
  if (code === 'SALES_TAX_RATE_INVALID' || code === 'SALES_TAX_RATE_REQUIRED') return '/masters/tax-rates';
  return null;
}

function PausedBanner({ profile }: { profile: RecurringProfileDetail }) {
  const { t } = useSalesTranslation();
  if (profile.status !== 'paused') return null;
  if (profile.pausedReason === 'generation_failed') {
    const code = profile.lastError?.code ?? '';
    const link = failureTarget(code);
    return (
      <Alert
        tone="warning"
        title={t('sales:recurring.paused.generationFailed.title')}
        description={
          <span className="flex flex-col gap-1">
            <span data-testid="paused-reason">{t('sales:recurring.paused.generationFailed.body', { reason: translateCode(code) })}</span>
            {link ? (
              <Link to={link} className={LINK_CLASS}>
                {t(`sales:recurring.paused.fix.${code === 'SALES_ITEM_INVALID' ? 'item' : code === 'SALES_CUSTOMER_INVALID' ? 'customer' : 'taxRate'}`)}
              </Link>
            ) : null}
          </span>
        }
      />
    );
  }
  if (profile.pausedReason === 'owner_no_access') {
    return <Alert tone="warning" title={t('sales:recurring.paused.ownerNoAccess.title')} description={t('sales:recurring.paused.ownerNoAccess.body')} />;
  }
  return <Alert tone="info" title={t('sales:recurring.paused.manual')} />;
}

/** The translated reason of a recorded error code (the code is stored without params, so it has its own wording); unknown codes read generically. */
function translateCode(code: string): string {
  const key = `sales:recurring.paused.failure.${code}`;
  return (i18n.exists(key) ? i18n.t(key as never) : i18n.t('sales:recurring.paused.failure.unknown' as never)) as string;
}

function RecentInvoices({ profile }: { profile: RecurringProfileDetail }) {
  const { t } = useSalesTranslation();
  return (
    <SectionCard title={t('sales:recurring.recent.title')}>
      {profile.recentInvoices.length === 0 ? (
        <p className="text-sm text-text-muted">{t('sales:recurring.recent.none')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {profile.recentInvoices.map((inv) => (
            <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <Link to={invoicePath(inv.id)} className={LINK_CLASS}>
                {formatDate(inv.date)} · <DocumentNumber number={inv.number} />
              </Link>
              <span className="flex items-center gap-3">
                <span className="tabular-nums text-text">{formatMoney(inv.grandTotal)}</span>
                <SalesStatusChip status={inv.status} review={inv.review} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** The form of a profile: name, template, schedule and Save. `profile` null = a new one. */
function ProfileForm({ profile, onSaved }: { profile: RecurringProfileDetail | null; onSaved?: (() => void) | undefined }) {
  const { t } = useSalesTranslation();
  const fieldError = useFieldErrorText();
  const navigate = useNavigate();
  const invalidate = useInvalidateSales();
  const canWrite = usePermission(profile ? 'sales.edit' : 'sales.create');
  const readOnly = !canWrite || profile?.status === 'ended';
  const refs = useRecurringTemplateRefs(profile?.template ?? null);
  const seed = useMemo(() => (profile && refs.data ? templateSeedFrom(profile.template, refs.data) : undefined), [profile, refs.data]);
  const handle = useRef<SalesTemplateHandle | null>(null);
  const [name, setName] = useState(profile?.name ?? '');
  const [schedule, setSchedule] = useState<ScheduleState>(() => (profile ? scheduleStateFrom(profile.schedule) : newScheduleState()));
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<readonly string[] | undefined>(profile?.upcoming);
  const mutation = useMutation({
    mutationFn: ({ body, version }: { body: Parameters<typeof createRecurringProfile>[0]; version: number | null }): Promise<RecurringProfileView> =>
      version === null || !profile ? createRecurringProfile(body) : updateRecurringProfile(profile.id, body, version),
  });

  if (profile && refs.error) return <ApiErrorState error={refs.error} onRetry={() => void refs.refetch()} what={t('sales:recurring.what')} />;
  if (profile && !seed) return <PageSkeleton variant="form" />;

  async function save() {
    setBanner(null);
    const template = handle.current?.build() ?? null;
    const builtSchedule = validateSchedule(schedule);
    const nextErrors: FormErrors = { ...builtSchedule.errors };
    if (name.trim() === '') nextErrors['name'] = 'REQUIRED';
    setErrors(nextErrors);
    if (!template || !builtSchedule.schedule || Object.keys(nextErrors).length > 0) {
      setBanner(t('sales:entry.fixErrors'));
      return;
    }
    try {
      const saved = await mutation.mutateAsync({ body: { name: name.trim(), template, schedule: builtSchedule.schedule }, version: profile ? profile.version : null });
      void invalidate();
      setUpcoming(saved.upcoming);
      toast({ tone: 'success', title: t('sales:recurring.toast.saved') });
      if (!profile) void navigate(recurringPath(saved.id), { state: { created: true } satisfies ArrivalState });
      else onSaved?.();
    } catch (error) {
      if (error instanceof ApiError) {
        const mapped = serverFormErrors(error.fieldIssues, error.reason, error.params, []);
        const scheduleOnly = Object.fromEntries(Object.entries(mapped).filter(([k]) => k.startsWith('schedule.')));
        if (Object.keys(scheduleOnly).length > 0) setErrors((prev) => ({ ...prev, ...scheduleOnly }));
        if (error.status === 409 && error.reason === 'SALES_VERSION_CONFLICT') onSaved?.();
        handle.current?.showServerError(error);
      }
      setBanner(translateApiError(error));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {banner ? <Alert tone="danger" title={banner} /> : null}
      <SectionCard title={t('sales:recurring.field.name')} description={t('sales:recurring.draftsOnly')}>
        <div className="flex max-w-xl flex-col gap-1">
          <label htmlFor="recurring-name" className="text-sm font-medium text-text">
            {t('sales:recurring.field.name')}
          </label>
          <Input
            id="recurring-name"
            value={name}
            maxLength={120}
            autoComplete="off"
            disabled={readOnly}
            placeholder={t('sales:recurring.field.namePlaceholder')}
            onChange={(e) => {
              setName(e.target.value);
              setErrors((prev) => ({ ...prev, name: '' }));
            }}
            aria-invalid={Boolean(errors['name'])}
          />
          {errors['name'] ? <span className="text-xs text-danger">{fieldError(errors['name'])}</span> : null}
        </div>
      </SectionCard>
      <FormSection title={t('sales:recurring.template.title')} aria-label={t('sales:recurring.template.title')}>
        <SalesDocumentEntry mode="template" templateSeed={seed} templateHandle={handle} templateReadOnly={readOnly} onDone={() => undefined} onCancel={() => undefined} />
      </FormSection>
      <RecurringScheduleForm value={schedule} onChange={setSchedule} errors={errors} disabled={readOnly} upcoming={upcoming}
        labels={{
          draftsOnly: t('sales:recurring.draftsOnly'),
          endAfterCount: t('sales:recurring.schedule.end.count'),
          maxOccurrences: t('sales:recurring.schedule.maxOccurrences'),
          upcomingTitle: t('sales:recurring.schedule.upcomingTitle'),
          upcomingNone: t('sales:recurring.schedule.upcomingNone'),
        }}
      />
      {readOnly ? null : (
        <FormActions
          className="rounded-lg border"
          start={
            <Button type="button" variant="ghost" onClick={() => void navigate(RECURRING_PATH)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
          }
          end={
            <Button type="button" loading={mutation.isPending} onClick={() => void save()}>
              {profile ? t('sales:recurring.save.update') : t('sales:recurring.save.create')}
            </Button>
          }
        />
      )}
    </div>
  );
}
