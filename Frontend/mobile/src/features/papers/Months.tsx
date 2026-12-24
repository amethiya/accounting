import { isMonthItemDone } from '@books/shared';
import type { MarkMonthBody, MonthItemView, MonthView, PortalMonthsView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { markMonth } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Card, Chip, Notice, Txt } from '../../shared/ui';
import type { Tone } from '../../shared/ui';
import { periodText } from '../alerts/sentence';

const TONES: Record<MonthItemView['state'], Tone> = { missing: 'warning', sent: 'info', all: 'success', none: 'success', again: 'danger' };

function Item({ item, period, busy, mark }: { item: MonthItemView; period: string; busy: boolean; mark: ((body: MarkMonthBody) => void) | null }) {
  const { t } = useT();
  const router = useRouter();
  const { can } = useAccess();
  const maySend = can('portal.create');
  const done = isMonthItemDone(item);
  const about = { period, kind: item.kind };
  return (
    <View style={{ gap: 8, paddingTop: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Txt style={{ fontWeight: '600', flexGrow: 1 }}>{t(`papers.kind.${item.kind}`)}</Txt>
        <Chip tone={TONES[item.state]} label={item.state === 'sent' ? t('papers.month.itemSent', { count: item.papers }) : t(`papers.month.item.${item.state}`)} />
      </View>
      {item.note && item.state === 'again' ? <Notice tone="warning">{item.note}</Notice> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!done && maySend ? (
          <Button style={{ flexGrow: 1 }} label={t(item.papers > 0 ? 'papers.month.more' : 'papers.month.send')} onPress={() => router.push({ pathname: '/send', params: { kind: item.kind, month: period } })} />
        ) : null}
        {mark && !done ? (
          <Button style={{ flexGrow: 1 }} kind="secondary" disabled={busy} label={t(item.papers > 0 ? 'papers.month.allSent' : 'papers.month.nothing')} onPress={() => mark({ state: item.papers > 0 ? 'all' : 'none', ...about })} />
        ) : null}
        {mark && done ? <Button style={{ flexGrow: 1 }} kind="plain" disabled={busy} label={t('papers.month.undo')} onPress={() => mark({ state: 'open', ...about })} /> : null}
      </View>
    </View>
  );
}

function Month({ month, busy, mark }: { month: MonthView; busy: boolean; mark: ((body: MarkMonthBody) => void) | null }) {
  const { t, language } = useT();
  const late = month.state === 'late';
  return (
    <Card>
      <Txt as="heading">{periodText(month.period, language)}</Txt>
      <Txt as="small" color={late ? 'danger' : 'textMuted'}>{t(late ? 'papers.month.wasDue' : 'papers.month.dueOn', { date: formatDate(month.dueOn) })}</Txt>
      {month.items.map((item) => (
        <Item key={item.kind} item={item} period={month.period} busy={busy} mark={mark} />
      ))}
    </Card>
  );
}

const FIRST = 2;

/** What the accountant still needs, month by month. A complete month needs nothing, so it is left out. */
export function MissingPapers({ view }: { view: PortalMonthsView }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const { mutate, isPending, error } = useMutation({
    mutationFn: markMonth,
    onSuccess: (next) => queryClient.setQueryData([...key, 'paperMonths'], next),
  });
  // The oldest first: it is the most urgent, and the one Home names.
  const open = view.months.filter((m) => m.state !== 'complete').reverse();
  return (
    <>
      <Txt as="heading">{t('papers.missing')}</Txt>
      {error ? <Notice tone="danger">{errorText(error)}</Notice> : null}
      {open.length === 0 ? <Notice tone="success">{t('papers.allIn')}</Notice> : null}
      {(all ? open : open.slice(0, FIRST)).map((m) => (
        <Month key={m.period} month={m} busy={isPending} mark={view.can.mark ? mutate : null} />
      ))}
      {!all && open.length > FIRST ? <Button kind="secondary" label={t('actions.loadMore')} onPress={() => setAll(true)} /> : null}
    </>
  );
}
