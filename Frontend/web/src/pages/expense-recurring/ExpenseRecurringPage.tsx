import type { ExpenseRecurringDetail, ExpenseRecurringView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Repeat } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';

import {
  EXPENSE_LIST_PATH,
  ExpenseNumber,
  ExpenseRecurringStatusChip,
  ExpenseStatusChip,
  PaymentModeChip,
  RECURRING_EXPENSES_PATH,
  expensePath,
  expenseScheduleSummary,
  expenseServerFormErrors,
  expenseTemplateSeedFrom,
  recurringExpensePath,
  useExpenseDefaults,
  useExpenseRecurring,
  useExpenseTemplateParty,
  useInvalidateExpenses,
} from '../../entities/expense/index.js';
import type { ExpenseTemplateHandle, FormErrors } from '../../entities/expense/index.js';
import { newScheduleState, scheduleStateFrom, validateSchedule } from '../../entities/recurring-schedule/index.js';
import type { ScheduleState } from '../../entities/recurring-schedule/index.js';
import { ExpenseRecurringActions } from '../../features/manage-expense-recurring-profile/index.js';
import { ApiError } from '../../shared/api/client.js';
import { createExpenseRecurring, updateExpenseRecurring } from '../../shared/api/expenses.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { i18n, translateApiError, useExpensesTranslation, useFieldErrorText } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Card, FadeIn, FormActions, Input, PageHeader, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';
import { ExpenseEntry } from '../../widgets/expense-entry/index.js';
import { RecurringScheduleForm } from '../../widgets/recurring-schedule-form/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ArrivalState {
  created?: boolean | undefined;
  generated?: Array<{ id: string; date: string }> | undefined;
}

/**
 * `/expenses/recurring/new` and `/expenses/recurring/:id` (T-1513 D3, D4). A new profile and an existing one share the form:
 * a name, the expense template (the expense entry form in `template` mode, with "Due in N days" instead of dates) and the
 * schedule. An existing profile adds its status, actions, the pause banner and the recent expenses. Creating and running
 * need the Recurring feature on; the view always opens.
 */
export function ExpenseRecurringPage() {
  const { id } = useParams();
  return id ? <ViewProfile id={id} /> : <NewProfileGate />;
}

function NewProfileGate() {
  const defaults = useExpenseDefaults();
  const canCreate = usePermission('expenses.create');
  if (defaults.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!defaults.data?.features.recurringExpenses || !canCreate) return <Navigate to={EXPENSE_LIST_PATH} replace />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <NewHeader />
      <ProfileForm profile={null} />
    </div>
  );
}

function BackLink() {
  const { t } = useExpensesTranslation();
  return (
    <Link to={RECURRING_EXPENSES_PATH} className={`${BACK_CLASS} max-md:hidden`}>
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t('expenses:recurring.back')}
    </Link>
  );
}

function NewHeader() {
  const { t } = useExpensesTranslation();
  return <PageHeader icon={Repeat} title={t('expenses:recurring.title.new')} description={t('expenses:recurring.description.new')} />;
}

function ViewProfile({ id }: { id: string }) {
  const { t } = useExpensesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const query = useExpenseRecurring(id);
  const profile = query.data;
  usePageCrumb(profile?.name);
  const [generated, setGenerated] = useState<Array<{ id: string; date: string }> | null>(null);
  const shownGenerated = generated ?? arrival.generated ?? null;

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('expenses:recurring.what')} />;
  if (!profile) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <FadeIn className="flex flex-col gap-4">
      <BackLink />
      <PageHeader
        icon={Repeat}
        title={profile.name}
        meta={<ExpenseRecurringStatusChip status={profile.status} pausedReason={profile.pausedReason} showReason={false} />}
        description={`${profile.party?.name ?? profile.vendorName ?? t('expenses:recurring.noVendor')} · ${t('expenses:recurring.generatedCount', { count: profile.generatedCount })}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExpenseRecurringActions profile={profile} onChanged={() => void query.refetch()} onRan={setGenerated} onOpenDraft={(path) => void navigate(path)} />
          </div>
        }
      />
      {arrival.created ? <Alert tone="success" title={t('expenses:recurring.created')} /> : null}
      <PausedBanner profile={profile} />
      {shownGenerated && shownGenerated.length > 0 ? (
        <Alert
          tone="success"
          title={t('expenses:recurring.ranBanner', { count: shownGenerated.length })}
          description={
            <span className="flex flex-wrap gap-x-3" data-testid="generated-drafts">
              {shownGenerated.map((g) => (
                <Link key={g.id} to={expensePath(g.id)} className={LINK_CLASS}>
                  {formatDate(g.date)}
                </Link>
              ))}
            </span>
          }
        />
      ) : null}
      <Card className="flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-4 text-sm shadow-card">
        <span className="text-text-muted">
          {t('expenses:recurring.field.schedule')}: <span className="font-medium text-text">{expenseScheduleSummary(t, profile.schedule)}</span>
        </span>
        <span className="text-text-muted">
          {t('expenses:recurring.field.nextRun')}: <span className="font-medium text-text tabular-nums">{profile.nextRunDate ? formatDate(profile.nextRunDate) : '—'}</span>
        </span>
        <span className="text-text-muted">
          {t('expenses:recurring.field.lastRun')}: <span className="font-medium text-text tabular-nums">{profile.lastRunAt ? formatDateTime(profile.lastRunAt) : '—'}</span>
        </span>
        <span className="text-text-muted">
          {t('expenses:recurring.field.owner')}: <span className="font-medium text-text">{profile.owner.name}</span>
        </span>
        <span className="text-text-muted">
          {t('expenses:recurring.field.templateTotal')}: <span className="font-medium text-text tabular-nums">{formatMoney(profile.templateTotals.grandTotal)}</span>
        </span>
        <PaymentModeChip value={profile.paymentMode} />
      </Card>
      <ProfileForm key={`${profile.id}-${profile.version}`} profile={profile} onSaved={() => void query.refetch()} />
      <RecentExpenses profile={profile} />
    </FadeIn>
  );
}

/** Where the cause of a failed run lives: the master the code names, when it names one. */
const FAILURE_TARGET: Record<string, { path: string; key: 'category' | 'supplier' | 'taxRate' | 'account' }> = {
  EXPENSE_CATEGORY_INVALID: { path: '/masters/expense-categories', key: 'category' },
  EXPENSE_CATEGORY_LEDGER_INVALID: { path: '/masters/expense-categories', key: 'category' },
  EXPENSE_PARTY_INVALID: { path: '/masters/parties', key: 'supplier' },
  EXPENSE_TAX_RATE_INVALID: { path: '/masters/tax-rates', key: 'taxRate' },
  EXPENSE_RCM_NEEDS_TAX_RATE: { path: '/masters/tax-rates', key: 'taxRate' },
  EXPENSE_PAID_FROM_INVALID: { path: '/masters/bank-accounts', key: 'account' },
};

/** The translated reason of a recorded error code (stored without params, so it has its own wording); unknown codes read generically. */
function translateCode(code: string): string {
  const key = `expenses:recurring.paused.failure.${code}`;
  return (i18n.exists(key) ? i18n.t(key as never) : i18n.t('expenses:recurring.paused.failure.unknown' as never)) as string;
}

function PausedBanner({ profile }: { profile: ExpenseRecurringDetail }) {
  const { t } = useExpensesTranslation();
  if (profile.status !== 'paused') return null;
  if (profile.pausedReason === 'generation_failed') {
    const code = profile.lastError?.code ?? '';
    const target = FAILURE_TARGET[code];
    return (
      <Alert
        tone="warning"
        title={t('expenses:recurring.paused.generationFailed.title')}
        description={
          <span className="flex flex-col gap-1">
            <span data-testid="paused-reason">{t('expenses:recurring.paused.generationFailed.body', { reason: translateCode(code) })}</span>
            {target ? (
              <Link to={target.path} className={LINK_CLASS}>
                {t(`expenses:recurring.paused.fix.${target.key}`)}
              </Link>
            ) : null}
          </span>
        }
      />
    );
  }
  if (profile.pausedReason === 'owner_no_access') {
    return <Alert tone="warning" title={t('expenses:recurring.paused.ownerNoAccess.title')} description={t('expenses:recurring.paused.ownerNoAccess.body')} />;
  }
  return <Alert tone="info" title={t('expenses:recurring.paused.manual')} />;
}

function RecentExpenses({ profile }: { profile: ExpenseRecurringDetail }) {
  const { t } = useExpensesTranslation();
  return (
    <SectionCard title={t('expenses:recurring.recent.title')} aria-label={t('expenses:recurring.recent.title')}>
      {profile.recentExpenses.length === 0 ? (
        <p className="text-sm text-text-muted">{t('expenses:recurring.recent.none')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {profile.recentExpenses.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <Link to={expensePath(e.id)} className={LINK_CLASS}>
                {formatDate(e.date)} · <ExpenseNumber number={e.number} underReview={e.review?.state === 'submitted' || e.review?.state === 'returned'} />
              </Link>
              <span className="flex items-center gap-3">
                <span className="tabular-nums text-text">{formatMoney(e.grandTotal)}</span>
                <ExpenseStatusChip status={e.status} review={e.review} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

/** The form of a profile: name, template, schedule and Save. `profile` null = a new one. */
function ProfileForm({ profile, onSaved }: { profile: ExpenseRecurringDetail | null; onSaved?: (() => void) | undefined }) {
  const { t } = useExpensesTranslation();
  const fieldError = useFieldErrorText();
  const navigate = useNavigate();
  const invalidate = useInvalidateExpenses();
  const canWrite = usePermission(profile ? 'expenses.edit' : 'expenses.create');
  const readOnly = !canWrite || profile?.status === 'ended';
  const partyQuery = useExpenseTemplateParty(profile?.template.partyId);
  const seed = useMemo(() => {
    if (!profile) return undefined;
    if (profile.template.partyId && !partyQuery.data) return undefined;
    return expenseTemplateSeedFrom(profile.template, partyQuery.data ?? null);
  }, [profile, partyQuery.data]);
  const handle = useRef<ExpenseTemplateHandle | null>(null);
  const [name, setName] = useState(profile?.name ?? '');
  const [schedule, setSchedule] = useState<ScheduleState>(() => (profile ? scheduleStateFrom(profile.schedule) : newScheduleState()));
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<readonly string[] | undefined>(profile?.upcoming);
  const mutation = useMutation({
    mutationFn: ({ body, version }: { body: Parameters<typeof createExpenseRecurring>[0]; version: number | null }): Promise<ExpenseRecurringView> =>
      version === null || !profile ? createExpenseRecurring(body) : updateExpenseRecurring(profile.id, body, version),
  });

  if (profile && partyQuery.error) return <ApiErrorState error={partyQuery.error} onRetry={() => void partyQuery.refetch()} what={t('expenses:recurring.what')} />;
  if (profile && !seed) return <Skeleton className="h-64 w-full" />;

  async function save() {
    setBanner(null);
    const template = handle.current?.build() ?? null;
    const builtSchedule = validateSchedule(schedule);
    const nextErrors: FormErrors = { ...builtSchedule.errors };
    if (name.trim() === '') nextErrors['name'] = 'REQUIRED';
    setErrors(nextErrors);
    if (!template || !builtSchedule.schedule || Object.keys(nextErrors).length > 0) {
      setBanner(t('expenses:entry.fixErrors'));
      return;
    }
    try {
      const saved = await mutation.mutateAsync({ body: { name: name.trim(), template, schedule: builtSchedule.schedule }, version: profile ? profile.version : null });
      void invalidate();
      setUpcoming(saved.upcoming);
      toast({ tone: 'success', title: t('expenses:recurring.toast.saved') });
      if (!profile) void navigate(recurringExpensePath(saved.id), { state: { created: true } satisfies ArrivalState });
      else onSaved?.();
    } catch (error) {
      if (error instanceof ApiError) {
        const scheduleOnly = Object.fromEntries(
          Object.entries(expenseServerFormErrors(error.fieldIssues, undefined, undefined, [])).filter(([k]) => k.startsWith('schedule.')),
        );
        if (Object.keys(scheduleOnly).length > 0) setErrors((prev) => ({ ...prev, ...scheduleOnly }));
        if (error.status === 409 && error.reason === 'EXPENSE_VERSION_CONFLICT') onSaved?.();
        if (error.reason === 'EXPENSE_RECURRING_TEMPLATE_INVALID') {
          // The wrapped reason is what the user can act on: show it on its own field and in words.
          const wrapped = typeof error.params?.['reason'] === 'string' ? error.params['reason'] : undefined;
          handle.current?.showServerError(new ApiError(error.status, error.code, error.message, error.fields, { ...(wrapped ? { reason: wrapped } : {}), ...(error.fieldIssues ? { fieldIssues: error.fieldIssues } : {}) }));
          setBanner(wrapped ? `${translateApiError(error)} ${translateCode(wrapped)}` : translateApiError(error));
          return;
        }
        handle.current?.showServerError(error);
      }
      setBanner(translateApiError(error));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {banner ? <Alert tone="danger" title={banner} /> : null}
      <SectionCard title={t('expenses:recurring.section.name')} description={t('expenses:recurring.draftsOnly')}>
      <div className="flex max-w-xl flex-col gap-1">
        <label htmlFor="recurring-name" className="text-sm font-medium text-text">
          {t('expenses:recurring.field.name')}
        </label>
        <Input
          id="recurring-name"
          value={name}
          maxLength={120}
          autoComplete="off"
          disabled={readOnly}
          placeholder={t('expenses:recurring.field.namePlaceholder')}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((prev) => ({ ...prev, name: '' }));
          }}
          aria-invalid={Boolean(errors['name'])}
        />
        {errors['name'] ? <span className="text-xs text-danger">{fieldError(errors['name'])}</span> : null}
      </div>
      </SectionCard>
      <section aria-label={t('expenses:recurring.template.title')} className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-text">{t('expenses:recurring.template.title')}</h2>
        <ExpenseEntry mode="template" templateSeed={seed} templateHandle={handle} templateReadOnly={readOnly} onDone={() => undefined} onCancel={() => undefined} />
      </section>
      <RecurringScheduleForm
        value={schedule}
        onChange={setSchedule}
        errors={errors}
        disabled={readOnly}
        upcoming={upcoming}
        labels={{
          draftsOnly: t('expenses:recurring.draftsOnly'),
          endAfterCount: t('expenses:recurring.schedule.endAfterCount'),
          maxOccurrences: t('expenses:recurring.schedule.maxOccurrences'),
          upcomingTitle: t('expenses:recurring.schedule.upcomingTitle'),
          upcomingNone: t('expenses:recurring.schedule.upcomingNone'),
        }}
      />
      {readOnly ? null : (
        <FormActions
          className="rounded-lg border"
          start={
            <Button type="button" variant="ghost" onClick={() => void navigate(RECURRING_EXPENSES_PATH)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
          }
          end={
            <Button type="button" loading={mutation.isPending} onClick={() => void save()}>
              {profile ? t('expenses:recurring.save.update') : t('expenses:recurring.save.create')}
            </Button>
          }
        />
      )}
    </div>
  );
}
