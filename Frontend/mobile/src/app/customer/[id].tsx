import { useLocalSearchParams } from 'expo-router';

import { ReportList } from '../../features/reports/ReportList';
import { useT } from '../../shared/i18n';
import { useBack } from '../../shared/session/useBack';
import { Screen } from '../../shared/ui';

/** One customer's reports, read without leaving the firm's own workspace. */
export default function CustomerReports() {
  const { t } = useT();
  const back = useBack();
  const { id, name = '' } = useLocalSearchParams<{ id: string; name?: string }>();
  return (
    <Screen title={t('reports.title')} subtitle={name} onBack={back}>
      <ReportList companyId={id} name={name} />
    </Screen>
  );
}
