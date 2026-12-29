import { cashPlanSettingsBody } from '@books/shared';
import type { CashPlanWeek } from '@books/shared';
import { ArrowDownToLine, ArrowUpFromLine, TrendingDown, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { CashEntries } from './CashEntries.js';
import { CashItems } from './CashItems.js';
import { getCashPlan, saveCashPlanSettings } from '../../shared/api/cash-plan.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useCashPlanTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatMoneyCompact } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, ChartCard, Drawer, Form, LineChart, PageSkeleton, PlainTable, SectionCard, StatCard, col, toast } from '../../shared/ui/index.js';

/** `/banking/cash-plan`: money in the bank and in cash for each of the next 90 days, from what is already due. */
export function CashPlanPage() {
  const { t } = useCashPlanTranslation();
  const query = useModuleQuery(['cash-plan', 'plan'], getCashPlan);
  const [limiting, setLimiting] = useState(false);
  const save = useModuleMutation(saveCashPlanSettings);

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('cashPlan:what')} />;
  const plan = query.data;
  if (!plan) return <PageSkeleton variant="figures" />;
  const limit = plan.settings.minBalance;
  const below = plan.firstBelow;
  const late = plan.lateFromCustomers;
  const belowText = below
    ? {
        date: formatDate(below.date),
        balance: formatMoney(below.balance),
        limit: formatMoney(limit),
      }
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="primary" icon={Wallet} label={t('cashPlan:summary.opening')} value={formatMoney(plan.opening)} description={t('cashPlan:summary.openingHint')} />
        <StatCard tone="success" icon={ArrowDownToLine} label={t('cashPlan:summary.in')} value={formatMoney(plan.totalIn)} />
        <StatCard tone="info" icon={ArrowUpFromLine} label={t('cashPlan:summary.out')} value={formatMoney(plan.totalOut)} />
        <StatCard
          tone={below ? 'danger' : 'primary'}
          icon={TrendingDown}
          label={t('cashPlan:summary.lowest')}
          value={formatMoney(plan.lowest.balance)}
          description={t('cashPlan:summary.onDate', {
            date: formatDate(plan.lowest.date),
          })}
        />
      </div>
      {belowText ? (
        <Alert tone="danger" title={t(Number(below?.balance) < 0 ? 'cashPlan:alert.belowZero' : 'cashPlan:alert.below', belowText)} description={t('cashPlan:alert.belowBody')} />
      ) : (
        <Alert tone="success" title={t('cashPlan:alert.fine', { limit: formatMoney(limit) })} />
      )}
      {late.count > 0 ? (
        <Alert
          tone="warning"
          title={t('cashPlan:alert.lateTitle', {
            count: late.count,
            amount: formatMoney(late.amount),
          })}
          description={
            <>
              {t('cashPlan:alert.lateBody')}{' '}
              <Can permission="reports.view">
                <Link to="/outstanding/receivables" className="font-medium text-primary underline">
                  {t('cashPlan:alert.lateAction')}
                </Link>
              </Can>
            </>
          }
        />
      ) : null}
      <ChartCard
        title={t('cashPlan:chart.title')}
        description={t('cashPlan:chart.description', {
          from: formatDate(plan.today),
          to: formatDate(plan.until),
        })}
        height={320}
        actions={
          <Can permission="banking.edit">
            <Button variant="secondary" onClick={() => setLimiting(true)}>
              {t('cashPlan:settings.action')}
            </Button>
          </Can>
        }
      >
        <LineChart
          data={plan.days.map((d) => ({
            day: d.date,
            balance: Number(d.balance),
            limit: Number(limit),
          }))}
          categoryKey="day"
          categoryLabel={t('cashPlan:chart.day')}
          categoryFormatter={formatDate}
          series={[
            {
              key: 'balance',
              label: t('cashPlan:chart.balance'),
              color: 'chart1',
            },
            { key: 'limit', label: t('cashPlan:chart.limit'), color: 'danger' },
          ]}
          valueFormatter={(v) => formatMoneyCompact(v.toFixed(2))}
          ariaLabel={t('cashPlan:chart.title')}
        />
      </ChartCard>
      <CashItems />
      <CashEntries entries={plan.entries} />
      <SectionCard title={t('cashPlan:weeks.title')}>
        <PlainTable<CashPlanWeek>
          tableId="cash-plan.weeks"
          rows={plan.weeks}
          getRowId={(w) => w.from}
          emptyTitle={t('cashPlan:entries.empty')}
          columns={[
            col(
              'week',
              t('cashPlan:weeks.week'),
              (w) =>
                t('cashPlan:weeks.range', {
                  from: formatDate(w.from),
                  to: formatDate(w.to),
                }),
              { mobile: 'title' },
            ),
            col('in', t('cashPlan:weeks.in'), (w) => formatMoney(w.in), {
              kind: 'money',
            }),
            col('out', t('cashPlan:weeks.out'), (w) => formatMoney(w.out), {
              kind: 'money',
            }),
            col(
              'balance',
              t('cashPlan:weeks.balance'),
              (w) => <span className={Number(w.balance) < Number(limit) ? 'font-medium text-danger' : 'font-medium'}>{formatMoney(w.balance)}</span>,
              { kind: 'money' },
            ),
          ]}
        />
      </SectionCard>
      <Drawer open={limiting} onOpenChange={setLimiting} title={t('cashPlan:settings.title')}>
        <Form
          columns={1}
          schema={cashPlanSettingsBody}
          initialValues={{
            minBalance: limit,
            customerDelayDays: String(plan.settings.customerDelayDays),
            warn: plan.settings.warn,
            version: plan.settings.version,
          }}
          onCancel={() => setLimiting(false)}
          onSubmit={async (body) => {
            await save.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setLimiting(false);
          }}
          fields={[
            {
              name: 'minBalance',
              label: t('cashPlan:settings.minBalance'),
              type: 'money',
              required: true,
              hint: t('cashPlan:settings.minBalanceHint'),
            },
            {
              name: 'customerDelayDays',
              label: t('cashPlan:settings.delay'),
              type: 'number',
              required: true,
              validation: { maxLength: 2 },
              hint: t('cashPlan:settings.delayHint'),
            },
            {
              name: 'warn',
              label: t('cashPlan:settings.warn'),
              type: 'checkbox',
            },
          ]}
        />
      </Drawer>
    </div>
  );
}
