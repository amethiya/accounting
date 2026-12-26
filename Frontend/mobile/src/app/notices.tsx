import type { NoticeView, Paginated, PracticeNoticeRow } from '@books/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { NoticeState } from '../features/notices/NoticeState';
import { clientNotices, listNotices } from '../shared/api/endpoints';
import { noticeText, useT } from '../shared/i18n';
import { formatDate } from '../shared/lib/dates';
import { useDebounced } from '../shared/lib/useDebounced';
import { usePages } from '../shared/lib/usePages';
import { useSession } from '../shared/session/store';
import { useAccess, useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { useReload } from '../shared/session/useReload';
import { Button, Choices, Field, ListRow, Screen } from '../shared/ui';
import { Pages } from '../shared/ui/Pages';

const SHOW = ['open', 'late', 'soon', 'replied', 'all'] as const;

/** The firm's list also says whose notice it is. */
type NoticeRow = NoticeView & Partial<Pick<PracticeNoticeRow, 'company'>>;

/** Tax notices: of every client for the accounting firm, of its own for one business. */
export default function Notices() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const mayAdd = can('gst.create');
  const reload = useReload('notices');
  const firm = useSession((s) => s.workspace?.kind === 'firm');
  const [show, setShow] = useState<(typeof SHOW)[number]>('open');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages<Paginated<NoticeRow>>([...key, 'notices', show, term], (page, signal) =>
    (firm ? clientNotices : listNotices)({ show, search: term, page }, signal),
  );
  return (
    <Screen title={t('notices.title')} onBack={back} {...reload}>
      {mayAdd ? <Button label={t('notices.add')} onPress={() => router.push('/new-notice')} /> : null}
      <Choices label={t('platform.show')} value={show} onChange={setShow} options={SHOW.map((s) => ({ key: s, label: noticeText(`show.${s}`) }))} />
      <Field label={t('notices.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={pages} empty={t('notices.none')}>
        {(n) => (
          <ListRow
            key={n.id}
            title={n.subject}
            caption={[n.company?.name, `${noticeText(`tax.${n.tax}`)} · ${t('notices.replyByDay', { date: formatDate(n.replyBy) })}`].filter(Boolean).join('\n')}
            chips={<NoticeState notice={n} />}
            onPress={() => router.push({ pathname: '/notice/[id]', params: { id: n.id, ...(n.company ? { companyId: n.company.id } : {}) } })}
          />
        )}
      </Pages>
    </Screen>
  );
}
