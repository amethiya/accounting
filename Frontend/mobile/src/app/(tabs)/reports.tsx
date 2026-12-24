import { ReportList } from '../../features/reports/ReportList';
import { useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { Screen } from '../../shared/ui';

export default function Reports() {
  const { t } = useT();
  const name = useSession((s) => s.workspace?.name ?? '');
  return (
    <Screen inTabs title={t('reports.title')} subtitle={name}>
      <ReportList />
    </Screen>
  );
}
