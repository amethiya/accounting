import type { AdminAttentionKind, AdminHome } from '@books/shared';
import { AlarmClock, ArrowRight, CircleCheck, Hourglass, IndianRupee, Inbox, LifeBuoy, Lock, MailWarning, MoonStar, PiggyBank, Rocket, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { formatCount } from './format.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { EmptyState, SectionCard, StatCard } from '../../../shared/ui/index.js';

/** Where each line is dealt with. `late` = money or a customer is waiting right now. */
const ATTENTION: Record<AdminAttentionKind, { icon: LucideIcon; to: string; late?: true }> = {
  bills_overdue: { icon: AlarmClock, to: '/plans/bills?status=overdue', late: true },
  trials_ending: { icon: Hourglass, to: '/plans/customers?state=trialing' },
  trials_ended: { icon: Hourglass, to: '/plans/customers?state=trial_ended', late: true },
  website_requests: { icon: Inbox, to: '/website-leads', late: true },
  support_waiting: { icon: LifeBuoy, to: '/support-access' },
  firms_not_started: { icon: Rocket, to: '/firms?health=not_started' },
  firms_quiet: { icon: MoonStar, to: '/firms?health=quiet' },
  invitations_expired: { icon: MailWarning, to: '/partners' },
  users_locked: { icon: Lock, to: '/users?state=locked' },
};

export function AttentionCard({ items }: { items: AdminHome['attention'] }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <SectionCard title={t('attention.title')} description={t('attention.description')}>
      {items.length === 0 ? (
        <EmptyState variant="inline" icon={CircleCheck} title={t('attention.none')} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map(({ kind, count }) => {
            const { icon: Icon, to, late } = ATTENTION[kind];
            return (
              <li key={kind}>
                <Link
                  to={to}
                  className="group flex h-full items-center gap-3 rounded-lg border border-border p-3 text-sm transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${late ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-warning'}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 font-medium text-text">{t(`attention.${kind}`, { count })}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-text-subtle group-hover:text-primary" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

export function MoneyCards({ money }: { money: NonNullable<AdminHome['money']> }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const n = (value: number) => formatCount(value, i18n.language);
  const most = Math.max(1, ...money.byPlan.map((plan) => plan.customers));
  return (
    <section aria-label={t('money.title')} className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard tone="success" icon={IndianRupee} label={t('money.monthly')} value={formatMoney(money.monthlyRevenue)} description={t('money.monthlyHint')} />
        <StatCard tone="info" icon={PiggyBank} label={t('money.collected')} value={formatMoney(money.collectedThisMonth)} description={t('money.collectedHint')} />
        <StatCard tone="primary" icon={Users} label={t('money.customers')} value={n(money.payingCustomers)} description={t('money.trials', { count: money.trials })} href="/plans/customers" linkComponent={Link} />
        <StatCard tone={money.overdueBills > 0 ? 'danger' : 'primary'} icon={AlarmClock} label={t('money.overdue')} value={formatMoney(money.overdueAmount)} description={t('money.overdueBills', { count: money.overdueBills })} href="/plans/bills?status=overdue" linkComponent={Link} />
      </div>
      <SectionCard title={t('money.byPlan')} description={t('money.byPlanHint')}>
        {money.byPlan.length === 0 ? (
          <EmptyState variant="inline" title={t('money.noPlans')} />
        ) : (
          <ul className="flex flex-col gap-4">
            {money.byPlan.map((plan) => (
              <li key={plan.planId} className="flex flex-col gap-1.5 text-sm">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-text">{plan.planName}</span>
                  <span className="tabular-nums text-text-muted">{t('money.planLine', { count: plan.customers, amount: formatMoney(plan.monthlyRevenue) })}</span>
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${(plan.customers / most) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </section>
  );
}
