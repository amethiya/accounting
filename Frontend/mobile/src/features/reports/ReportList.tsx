import { useRouter } from 'expo-router';
import { Fragment } from 'react';

import { REPORT_GROUPS, REPORTS } from './reports';
import { useReportCatalog } from './useReportCatalog';
import { useT } from '../../shared/i18n';
import { Empty, Failed, ListRow, Loading, Txt } from '../../shared/ui';

/** The reports this person may read. `companyId` is set when a firm looks at one of its customers. */
export function ReportList({ companyId, name }: { companyId?: string; name?: string }) {
  const { t } = useT();
  const router = useRouter();
  const catalog = useReportCatalog(companyId);
  if (catalog.isPending) return <Loading />;
  if (catalog.isError) return <Failed error={catalog.error} onRetry={() => void catalog.refetch()} />;
  const allowed = new Set(catalog.data.groups.flatMap((g) => g.items.map((i) => i.key)));
  const shown = REPORTS.filter((r) => allowed.has(r.key));
  if (shown.length === 0) return <Empty>{t('reports.none')}</Empty>;
  return (
    <>
      {REPORT_GROUPS.map((group) => {
        const reports = shown.filter((r) => r.group === group);
        return reports.length > 0 ? (
          <Fragment key={group}>
            <Txt as="heading">{t(`reports.group.${group}`)}</Txt>
            {reports.map((r) => (
              <ListRow
                key={r.key}
                title={t(`reports.items.${r.key}.title`)}
                caption={t(`reports.items.${r.key}.description`)}
                onPress={() => router.push({ pathname: '/report/[key]', params: { key: r.key, ...(companyId ? { companyId, name: name ?? '' } : {}) } })}
              />
            ))}
          </Fragment>
        ) : null;
      })}
    </>
  );
}
