import type { PracticeGstReturnCell, PracticeGstStatusFilter } from '@books/shared';
import { useState } from 'react';

import { periodText } from '../features/alerts/sentence';
import { lastMonths } from '../features/papers/papers';
import { gstStatus } from '../shared/api/endpoints';
import { useT } from '../shared/i18n';
import type { AppKey } from '../shared/i18n';
import { formatDate } from '../shared/lib/dates';
import { useDebounced } from '../shared/lib/useDebounced';
import { usePages } from '../shared/lib/usePages';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { useReload } from '../shared/session/useReload';
import { Card, Chip, Choices, Field, Row, Screen, Txt } from '../shared/ui';
import type { Tone } from '../shared/ui';
import { Pages } from '../shared/ui/Pages';

const FILTERS: readonly { key: PracticeGstStatusFilter | 'all'; label: AppKey }[] = [
  { key: 'all', label: 'platform.all' },
  { key: 'overdue', label: 'gst.late' },
  { key: 'pending', label: 'gst.open' },
  { key: 'prepared', label: 'gst.prepared' },
  { key: 'filed', label: 'gst.filed' },
  { key: 'not_registered', label: 'gst.notRegistered' },
];
const tone: Record<PracticeGstReturnCell['status'], Tone> = { open: 'neutral', prepared: 'info', filed: 'success' };

/** One return in one line: not started, in progress or done, with the day that matters. */
function Return({ name, cell }: { name: string; cell: PracticeGstReturnCell }) {
  const { t } = useT();
  const when = cell.status === 'filed' ? (cell.filedOn ? t('gst.filedOn', { date: formatDate(cell.filedOn) }) : '') : t('gst.due', { date: formatDate(cell.due) });
  return (
    <>
      <Row label={name} value={when} />
      <Chip tone={cell.overdue ? 'danger' : tone[cell.status]} label={cell.overdue ? `${t(`gst.${cell.status}`)}, ${t('gst.late')}` : t(`gst.${cell.status}`)} />
    </>
  );
}

/** The accounting firm's clients, and how far the GST returns of one month are. */
export default function GstStatus() {
  const { t, language } = useT();
  const back = useBack();
  const key = useWorkspaceKey();
  const reload = useReload('gstStatus');
  // Returns are filed in the month after, so the last full month comes first.
  const [months] = useState(() => lastMonths(5).slice(1));
  const [period, setPeriod] = useState(months[0] ?? '');
  const [filter, setFilter] = useState<PracticeGstStatusFilter | 'all'>('all');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'gstStatus', period, filter, term], (page, signal) => gstStatus({ period, search: term, page, ...(filter === 'all' ? {} : { status: filter }) }, signal));
  const total = pages.first?.summary;
  return (
    <Screen title={t('gst.title')} onBack={back} {...reload}>
      <Choices label={t('gst.month')} value={period} onChange={setPeriod} options={months.map((m) => ({ key: m, label: periodText(m, language) }))} />
      {total ? (
        <Card>
          <Row label={t('gst.filedOf', { name: 'GSTR-1' })} value={`${total.gstr1Filed} / ${total.clients - total.notRegistered}`} />
          <Row label={t('gst.filedOf', { name: 'GSTR-3B' })} value={`${total.gstr3bFiled} / ${total.clients - total.notRegistered}`} />
          {total.overdue > 0 ? <Chip tone="danger" label={t('gst.lateClients', { count: total.overdue })} /> : null}
        </Card>
      ) : null}
      <Choices label={t('platform.show')} value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ key: f.key, label: t(f.label) }))} />
      <Field label={t('gst.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={pages} empty={t('platform.noMatch')}>
        {(r) => (
          <Card key={r.company.id}>
            <Txt style={{ fontWeight: '600' }}>{r.company.name}</Txt>
            {r.period === period ? null : <Txt as="small" color="textMuted">{t('gst.quarterly', { period: periodText(r.period, language) })}</Txt>}
            {r.gstr1 ? <Return name="GSTR-1" cell={r.gstr1} /> : null}
            {r.gstr3b ? <Return name="GSTR-3B" cell={r.gstr3b} /> : null}
            {r.gstr1 || r.gstr3b ? null : <Chip label={t('gst.notRegistered')} />}
          </Card>
        )}
      </Pages>
      <Txt as="small" color="textMuted">{t('gst.onWebsite')}</Txt>
    </Screen>
  );
}
