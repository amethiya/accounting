import { CreateMenu } from './CreateMenu.js';
import { firstNameOf, greetingPart } from './homeModel.js';
import type { NavLeafId } from './homeModel.js';
import { useFinancialYears } from '../../entities/accounting-book/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Badge, PageHeader } from '../../shared/ui/index.js';

/** The financial year chip: the year that contains today. Mounted only with `accounting.view`, so no refused request is sent. */
function FinancialYearChip() {
  const { t } = useAppTranslation('dashboard');
  const years = useFinancialYears();
  if (!years.data) return null;
  const today = todayIso();
  const current = years.data.find((year) => year.startDate <= today && today <= year.endDate);
  if (!current) return null;
  return <Badge variant="info">{t('meta.financialYear', { label: current.label })}</Badge>;
}

/** The company home's page header (T-4006): greeting, company name, FY chip, date and the Create menu. Shared by both company home variants. */
export function HomeHeader({ visibleLeaves }: { visibleLeaves: ReadonlySet<NavLeafId> }) {
  const { t } = useAppTranslation('dashboard');
  const user = useSessionStore((state) => state.user);
  const via = useSessionStore((state) => state.via);
  const canViewBooks = usePermission('accounting.view');
  const name = firstNameOf(user?.fullName) || t('greeting.fallback');
  return (
    <PageHeader
      title={t(`greeting.${greetingPart(new Date())}`, { name })}
      description={via?.name ?? ''}
      meta={
        <>
          {canViewBooks ? <FinancialYearChip /> : null}
          <span className="text-sm tabular-nums text-text-muted">{formatDate(todayIso())}</span>
        </>
      }
      primaryAction={<CreateMenu visibleLeaves={visibleLeaves} />}
    />
  );
}
