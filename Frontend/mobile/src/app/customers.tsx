import { useRouter } from 'expo-router';

import { PickCompany } from '../features/workspace/PickCompany';
import { useT } from '../shared/i18n';
import { useBack } from '../shared/session/useBack';

/** An accountant picks whose reports to read. */
export default function Customers() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack();
  return <PickCompany title={t('reports.pick')} onBack={back} onPick={({ id, name }) => router.push({ pathname: '/customer/[id]', params: { id, name } })} />;
}
