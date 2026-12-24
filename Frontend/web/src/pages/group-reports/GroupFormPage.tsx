import { Building2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';

import { useCompanyGroups } from '../../entities/company-group/index.js';
import { CompanyGroupForm } from '../../features/upsert-company-group/index.js';
import { useGroupReportsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, EmptyState, PageHeader, Skeleton } from '../../shared/ui/index.js';

/** `/group-reports/new` and `/group-reports/:id/edit`. */
export function GroupFormPage() {
  const { t } = useGroupReportsTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const query = useCompanyGroups();
  const group = query.data?.groups.find((g) => g.id === id) ?? null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={Building2} title={id ? t('groupReports:form.edit') : t('groupReports:form.create')} description={t('groupReports:form.description')} />
      {query.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('groupReports:list.what')} />
      ) : id && !group ? (
        <EmptyState title={t('groupReports:form.missing')} />
      ) : (
        <CompanyGroupForm
          key={group ? `${group.id}:${group.version}` : 'new'}
          group={group}
          onSaved={(savedId) => void navigate(`/group-reports/${savedId}`)}
          onCancel={() => void navigate(id ? `/group-reports/${id}` : '/group-reports')}
        />
      )}
    </div>
  );
}
