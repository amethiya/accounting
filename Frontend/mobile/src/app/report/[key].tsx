import type { ReportTableView } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PressableProps } from 'react-native';

import { dayOf, DAYS, isStock, lineOf, rangeDates, RANGES, REPORTS } from '../../features/reports/reports';
import type { Day, PhoneReport, Range } from '../../features/reports/reports';
import { useReportCatalog } from '../../features/reports/useReportCatalog';
import { readReport, reportPdf } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { shareFile } from '../../shared/lib/files';
import { useSession } from '../../shared/session/store';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { useTheme } from '../../shared/theme';
import { Button, Card, Choices, Empty, Failed, Loading, Notice, Row, Screen, ShareIcon, Txt } from '../../shared/ui';

function Line({ columns, row }: { columns: ReportTableView['columns']; row: ReportTableView['rows'][number] }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { title, amount, rest } = lineOf(columns, row);
  const strong = row.kind !== 'data' && row.kind !== 'note';
  const canOpen = rest.length > 0;
  const press: PressableProps = canOpen ? { accessibilityRole: 'button', 'aria-expanded': open, onPress: () => setOpen(!open) } : {};
  return (
    <View style={{ borderTopWidth: row.kind === 'total' ? 1 : 0, borderTopColor: colors.borderStrong, paddingLeft: row.depth * 10 }}>
      <Pressable
        {...press}
        accessibilityLabel={[title, amount].filter(Boolean).join(', ')}
        style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, minHeight: canOpen ? 44 : 0, alignItems: 'center' }}
      >
        <Txt style={[{ flex: 1 }, strong ? { fontWeight: '700' } : null]}>{title}</Txt>
        {amount ? <Txt as={strong ? 'money' : 'body'} style={{ fontVariant: ['tabular-nums'] }}>{amount}</Txt> : null}
      </Pressable>
      {open ? (
        <View style={{ paddingLeft: 12, paddingBottom: 8 }}>
          {rest.map((c, i) => (
            <Row key={i} label={c.label} value={c.value} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Table({ table, dated }: { table: ReportTableView; dated: boolean }) {
  const { t } = useT();
  // A total of nothing is still nothing.
  if (table.rows.every((row) => row.kind === 'total')) return <Empty>{t(dated ? 'reports.empty' : 'reports.emptyNow')}</Empty>;
  return (
    <>
      <Card style={{ gap: 0 }}>
        {table.rows.map((row, i) => (
          <Line key={i} columns={table.columns} row={row} />
        ))}
      </Card>
      {table.cut ? <Notice tone="info">{t('reports.cut')}</Notice> : null}
      {table.footnotes.map((note, i) => (
        <Txt key={i} as="small" color="textMuted">{note}</Txt>
      ))}
    </>
  );
}

function Report({ report, companyId, name }: { report: PhoneReport; companyId: string | undefined; name: string }) {
  const { t, language } = useT();
  const { colors } = useTheme();
  const back = useBack();
  const key = useWorkspaceKey();
  const [range, setRange] = useState<Range>('thisYear');
  const [day, setDay] = useState<Day>('today');
  const params: Record<string, string> = report.period === 'range' ? rangeDates(range) : report.period === 'asOf' ? { asOf: dayOf(day) } : {};
  const request = { key: report.key, stock: isStock(report), params, companyId };
  const table = useQuery({ queryKey: [...key, 'report', report.key, companyId ?? '', params, language], queryFn: ({ signal }) => readReport(request, signal) });
  const canExport = useReportCatalog(companyId).data?.groups.some((g) => g.items.some((i) => i.key === report.key && i.canExport)) ?? false;
  const title = t(`reports.items.${report.key}.title`);
  const share = useMutation({ mutationFn: async () => shareFile(await reportPdf(request), `${title} ${name}.pdf`, 'application/pdf') });
  return (
    <Screen
      title={title}
      subtitle={name}
      onBack={back}
      onRefresh={() => void table.refetch()}
      refreshing={table.isRefetching}
      footer={canExport ? <Button style={{ flex: 1 }} label={t('actions.sharePdf')} busy={share.isPending} disabled={!table.data} icon={<ShareIcon size={20} color={colors.primaryForeground} />} onPress={() => share.mutate()} /> : null}
    >
      {report.period === 'range' ? <Choices label={t('reports.when')} value={range} onChange={setRange} options={RANGES.map((r) => ({ key: r, label: t(`reports.range.${r}`) }))} /> : null}
      {report.period === 'asOf' ? <Choices label={t('reports.when')} value={day} onChange={setDay} options={DAYS.map((d) => ({ key: d, label: t(`reports.asOf.${d}`) }))} /> : null}
      {share.error ? <Notice tone="danger">{errorText(share.error)}</Notice> : null}
      {table.isPending ? (
        <Loading />
      ) : table.isError ? (
        <Failed error={table.error} onRetry={() => void table.refetch()} />
      ) : (
        <>
          {table.data.period ? <Txt as="small" color="textMuted">{table.data.period}</Txt> : null}
          <Table table={table.data} dated={report.period !== 'now'} />
        </>
      )}
    </Screen>
  );
}

export default function ReportScreen() {
  const { t } = useT();
  const back = useBack();
  const { key, companyId, name } = useLocalSearchParams<{ key: string; companyId?: string; name?: string }>();
  const workspace = useSession((s) => s.workspace?.name ?? '');
  const report = REPORTS.find((r) => r.key === key);
  if (!report) {
    return (
      <Screen title={t('reports.title')} onBack={back}>
        <Empty>{t('reports.none')}</Empty>
      </Screen>
    );
  }
  return <Report report={report} companyId={companyId} name={name || workspace} />;
}
