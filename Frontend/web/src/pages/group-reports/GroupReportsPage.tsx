import { Building2, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useCompanyGroups } from '../../entities/company-group/index.js';
import { useGroupReportsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, Card, CardSkeleton, EmptyState, PageHeader } from '../../shared/ui/index.js';

/** `/group-reports` (M25): the person's own groups of companies. */
export function GroupReportsPage() {
  const { t } = useGroupReportsTranslation();
  const query = useCompanyGroups();
  const create = (
    <Button asChild>
      <Link to="/group-reports/new">
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('groupReports:list.new')}
      </Link>
    </Button>
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={Building2} title={t('groupReports:page.title')} description={t('groupReports:page.description')} primaryAction={query.data?.groups.length ? create : null} />
      {query.isPending ? (
        <CardSkeleton className="h-40" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('groupReports:list.what')} />
      ) : query.data.groups.length === 0 ? (
        <Card>
          <EmptyState icon={Building2} title={t('groupReports:list.empty.title')} description={t('groupReports:list.empty.body')} action={create} />
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {query.data.groups.map((g) => (
            <li key={g.id}>
              <Card className="flex h-full flex-col gap-2 p-4">
                <Link to={`/group-reports/${g.id}`} className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {g.name}
                </Link>
                <p className="text-sm text-text-muted">{g.companies.map((c) => c.name ?? t('groupReports:list.noAccess')).join(', ')}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
