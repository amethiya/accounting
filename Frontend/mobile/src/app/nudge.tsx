import { isMonthItemDone } from '@books/shared';
import type { PracticeMonthListResponse } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { periodText } from '../features/alerts/sentence';
import { lastMonths } from '../features/papers/papers';
import { clientMonths, remindClients } from '../shared/api/endpoints';
import { errorText, useT } from '../shared/i18n';
import { formatDate } from '../shared/lib/dates';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { Button, Chip, Choices, Failed, ListRow, Loading, Notice, Row, Screen, Sheet, Txt } from '../shared/ui';

/** Up to 1,000 customers: "everyone" must mean everyone, so all pages are read before the button appears. */
async function everyMonth(period: string, signal: AbortSignal): Promise<{ rows: PracticeMonthListResponse['data']; totals: PracticeMonthListResponse['totals'] }> {
  const first = await clientMonths({ period, page: 1 }, signal);
  const rows = [...first.data];
  for (let page = 2; page <= first.totalPages; page++) rows.push(...(await clientMonths({ period, page }, signal)).data);
  return { rows, totals: first.totals };
}

const AT_ONCE = 200;
async function remindAll(period: string, ids: string[]): Promise<number> {
  let reminded = 0;
  for (let i = 0; i < ids.length; i += AT_ONCE) reminded += (await remindClients(period, ids.slice(i, i + AT_ONCE))).reminded;
  return reminded;
}

/** The accountant reminds every customer whose papers of a month are not all in, with one press. */
export default function Nudge() {
  const { t, language } = useT();
  const back = useBack('/(tabs)/papers');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [months] = useState(() => lastMonths(4));
  const [period, setPeriod] = useState(months[0] ?? '');
  const [asking, setAsking] = useState(false);
  const query = useQuery({ queryKey: [...key, 'clientMonths', period], queryFn: ({ signal }) => everyMonth(period, signal) });
  const missing = (query.data?.rows ?? []).filter((r) => r.state === 'open' || r.state === 'late');
  const remind = useMutation({
    mutationFn: () => remindAll(period, missing.map((r) => r.company.id)),
    onSettled: () => {
      setAsking(false);
      return queryClient.invalidateQueries({ queryKey: [...key, 'clientMonths'] });
    },
  });
  const month = periodText(period, language);
  const totals = query.data?.totals;
  return (
    <Screen
      title={t('nudge.title')}
      onBack={back}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
      footer={missing.length > 0 && !remind.isSuccess ? <Button style={{ flex: 1 }} label={t('nudge.button', { count: missing.length })} onPress={() => setAsking(true)} /> : null}
    >
      <Choices
        label={t('nudge.month')}
        value={period}
        onChange={(next) => {
          remind.reset();
          setPeriod(next);
        }}
        options={months.map((m) => ({ key: m, label: periodText(m, language) }))}
      />
      {remind.isSuccess ? <Notice tone="success">{t('nudge.done', { count: remind.data })}</Notice> : null}
      {remind.isError ? <Notice tone="danger">{errorText(remind.error)}</Notice> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Row label={t('nudge.complete')} value={String(totals?.complete ?? 0)} />
          <Row label={t('nudge.missing')} value={String(missing.length)} strong />
          {missing.length === 0 ? <Notice tone={totals && totals.complete > 0 ? 'success' : 'info'}>{t(totals && totals.complete > 0 ? 'nudge.allIn' : 'nudge.notOn')}</Notice> : null}
          {missing.map((r) => (
            <ListRow
              key={r.company.id}
              title={r.company.name}
              caption={r.items.filter((i) => !isMonthItemDone(i)).map((i) => t(`papers.kind.${i.kind}`)).join(', ')}
              chips={r.dueOn ? <Chip tone={r.state === 'late' ? 'warning' : 'neutral'} label={t(r.state === 'late' ? 'papers.month.wasDue' : 'papers.month.dueOn', { date: formatDate(r.dueOn) })} /> : null}
            />
          ))}
        </>
      )}
      <Sheet open={asking} title={t('nudge.askTitle', { count: missing.length })} busy={remind.isPending} onClose={() => setAsking(false)}>
        <Txt>{t('nudge.askBody', { month })}</Txt>
        <Button label={t('nudge.confirm')} busy={remind.isPending} onPress={() => remind.mutate()} />
        <Button kind="plain" label={t('actions.cancel')} disabled={remind.isPending} onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  );
}
