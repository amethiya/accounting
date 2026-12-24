import { useRouter } from 'expo-router';

import { paperTone } from './papers';
import type { Paper } from './papers';
import { useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { Chip, ListRow } from '../../shared/ui';
import { periodText } from '../alerts/sentence';

export function PaperRow({ paper }: { paper: Paper }) {
  const { t, language } = useT();
  const router = useRouter();
  const company = 'company' in paper ? paper.company : null;
  const about = `${t(`papers.kind.${paper.kind}`)}, ${periodText(paper.period, language)}`;
  return (
    <ListRow
      title={company?.name ?? about}
      caption={[...(company ? [about] : []), paper.fileName, formatDate(paper.createdAt)].join('\n')}
      chips={<Chip tone={paperTone[paper.status]} label={t(`papers.status.${company ? 'accountant' : 'customer'}.${paper.status}`)} />}
      onPress={() => router.push({ pathname: '/paper/[id]', params: { id: paper.id } })}
    />
  );
}
