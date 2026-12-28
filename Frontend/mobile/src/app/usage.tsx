import type { AdminUsageQuery } from '@books/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { adminUsage } from '../shared/api/endpoints';
import { platformText, useT } from '../shared/i18n';
import { formatDate } from '../shared/lib/dates';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { Bars, Card, Choices, Empty, Failed, Loading, Row, Screen, Segments, Trend, Txt } from '../shared/ui';

/** Which parts of the app people work in. Counts only, without names or anything from the books. */
export default function Usage() {
  const { t } = useT();
  const back = useBack();
  const key = useWorkspaceKey();
  const [days, setDays] = useState<AdminUsageQuery['days']>('30');
  const [audience, setAudience] = useState<AdminUsageQuery['audience']>('all');
  const query = useQuery({ queryKey: [...key, 'usage', days, audience], queryFn: ({ signal }) => adminUsage({ days, audience }, signal), placeholderData: keepPreviousData });
  const u = query.data;
  const used = u?.areas.filter((a) => a.people > 0) ?? [];
  const unused = u?.areas.filter((a) => a.people === 0) ?? [];
  const most = Math.max(...used.map((a) => a.people), 1);
  const busiest = Math.max(...(u?.trend ?? []).map((p) => p.people), 1);
  return (
    <Screen title={t('platform.usage')} onBack={back} onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <Segments value={days} onChange={setDays} options={(['7', '30', '90'] as const).map((d) => ({ key: d, label: t('platform.days', { count: Number(d) }) }))} />
      <Choices
        label={t('platform.whose')}
        value={audience}
        onChange={setAudience}
        options={[
          { key: 'all', label: t('platform.everyone') },
          { key: 'accountant', label: platformText('userKind.accountant') },
          { key: 'business', label: platformText('userKind.business') },
        ]}
      />
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !u || used.length === 0 ? (
        <Empty>{t('platform.nobody')}</Empty>
      ) : (
        <>
          <Card>
            <Txt as="figure">{t('platform.people', { count: u.activePeople })}</Txt>
            <Txt as="small" color="textMuted">{t('platform.peopleBefore', { count: u.previousActivePeople })}</Txt>
            <Trend
              label={u.trend.map((p) => `${formatDate(p.from)}: ${p.people}`).join(', ')}
              points={u.trend.map((p) => ({ key: p.from, part: p.people / busiest }))}
              from={u.trend[0] ? formatDate(u.trend[0].from) : ''}
              to={u.trend.at(-1) ? formatDate(u.trend.at(-1)?.from ?? '') : ''}
            />
            <Row label={t('platform.firmsAtWork')} value={`${u.activeFirms} / ${u.totalFirms}`} />
          </Card>
          {u.hints.length > 0 ? <Txt as="heading">{t('platform.improve')}</Txt> : null}
          {u.hints.map((h) => (
            <Card key={`${h.kind}-${h.area}`}>
              <Txt style={{ fontWeight: '600' }}>{platformText(`area.${h.area}`)}</Txt>
              <Txt as="small">{platformText(`hint.${h.kind}`, { count: h.value })}</Txt>
              <Txt as="small" color="textMuted">{platformText(`advice.${h.kind}`)}</Txt>
            </Card>
          ))}
          <Card>
            <Txt as="heading">{t('platform.parts')}</Txt>
            <Bars rows={used.map((a) => ({ key: a.area, label: platformText(`area.${a.area}`), value: t('platform.people', { count: a.people }), part: a.people / most }))} />
          </Card>
          {unused.length > 0 ? (
            <Card>
              <Txt as="heading">{t('platform.unused')}</Txt>
              <Txt as="small" color="textMuted">{unused.map((a) => platformText(`area.${a.area}`)).join(', ')}</Txt>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}
