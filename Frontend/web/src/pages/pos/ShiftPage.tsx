import { shiftCashBody, shiftCloseBody } from '@books/shared';
import type { PosShiftDetail, ShiftCashBody, ShiftCloseBody } from '@books/shared';
import { ShoppingCart, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import { Difference } from './ShiftsPage.js';
import { closeShift, getShift, moveShiftCash, settleShift } from '../../shared/api/pos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

const DIRECTIONS = ['out', 'in'] as const;

/** `/pos/shifts/:id`: one cashier's drawer, from opening cash to the count. */
export function ShiftPage() {
  const { t } = usePosTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['pos', 'shift', id], (signal) => getShift(id, signal));
  const [panel, setPanel] = useState<'move' | 'close' | null>(null);
  const move = useModuleMutation((body: ShiftCashBody) => moveShiftCash(id, body));
  const end = useModuleMutation((body: ShiftCloseBody) => closeShift(id, body));
  const settle = useModuleMutation((reason: string) => settleShift(id, reason));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.shifts')} />;
  const s = query.data;
  if (!s) return <PageSkeleton variant="figures" />;
  const hide = () => setPanel(null);
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    hide();
  };
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/pos/shifts">{t('pos:shift.back')}</BackLink>
      <SectionCard
        title={s.person.name}
        description={s.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={s.closedAt ? 'neutral' : 'info'}>{t(s.closedAt ? 'pos:shift.closed' : 'pos:shift.open')}</StatusChip>
            {s.closedAt ? null : (
              <Can permission="pos.edit">
                <Button variant="secondary" onClick={() => setPanel('move')}>
                  {t('pos:shift.move')}
                </Button>
                <Button onClick={() => setPanel('close')}>{t('pos:shift.close')}</Button>
              </Can>
            )}
            {s.difference !== null && compareMoney(s.difference, '0') !== 0 && !s.settled ? (
              <Can permission="pos.approve">
                <ReasonAction label={t('pos:shift.settle')} body={t('pos:shift.settleBody')} onSubmit={(reason) => settle.mutateAsync(reason)} />
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('pos:shift.opened'), value: formatDateTime(s.openedAt) },
            ...(s.closedAt ? [{ label: t('pos:shift.closedAt'), value: formatDateTime(s.closedAt) }] : []),
            { label: t('pos:shift.openingCash'), value: formatMoney(s.openingCash) },
            { label: t('pos:shift.expected'), value: s.expectedCash === null ? t('pos:shift.hidden') : formatMoney(s.expectedCash) },
            ...(s.countedCash === null
              ? []
              : [
                  { label: t('pos:shift.counted'), value: formatMoney(s.countedCash) },
                  { label: t('pos:shift.difference'), value: <Difference shift={s} /> },
                ]),
            ...(s.note ? [{ label: t('pos:field.note'), value: s.note }] : []),
            ...(s.settleReason ? [{ label: t('common:record.reason'), value: s.settleReason }] : []),
            ...(s.voucherId ? [{ label: t('pos:shift.settled'), value: <VoucherLink id={s.voucherId} /> }] : []),
          ]}
        />
      </SectionCard>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard tone="success" icon={ShoppingCart} label={t('pos:shift.sales')} value={String(s.sales)} />
        <StatCard tone="warning" icon={Undo2} label={t('pos:shift.returns')} value={String(s.returns)} />
        {(s.totals ?? []).map((m) => (
          <StatCard tone="success" key={m.method} label={t('pos:shift.received', { method: t(`pos:method.${m.method}`) })} value={formatMoney(m.amount)} />
        ))}
      </div>
      <SectionCard title={t('pos:shift.moves')}>
        <PlainTable<PosShiftDetail['cashMoves'][number]>
          tableId="pos.cashMoves"
          rows={s.cashMoves}
          emptyTitle={t('pos:shift.noMoves')}
          columns={[
            col('direction', t('pos:shift.direction'), (m) => t(`pos:shift.${m.direction}`), { mobile: 'title' }),
            col('at', t('pos:field.time'), (m) => formatDateTime(m.at)),
            col('ledger', t('pos:shift.account'), (m) => m.ledger),
            col('note', t('pos:field.note'), (m) => m.note ?? '—'),
            col('amount', t('pos:field.amount'), (m) => formatMoney(m.amount), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      <Drawer open={panel === 'move'} onOpenChange={(o) => (o ? undefined : hide())} title={t('pos:shift.move')} description={t('pos:shift.moveBody')}>
        <Form
          schema={shiftCashBody}
          initialValues={{ direction: 'out' as string, ledgerId: '', amount: '', note: '' }}
          toBody={(v) => blankToNull(v)}
          onCancel={hide}
          onSubmit={async (body) => {
            await move.mutateAsync(body);
            saved();
          }}
          fields={[
            { name: 'direction', label: t('pos:shift.direction'), type: 'select', required: true, options: DIRECTIONS.map((d) => ({ value: d, label: t(`pos:shift.${d}`) })) },
            { name: 'ledgerId', label: t('pos:shift.account'), type: 'select', required: true, options: s.accounts.map((a) => ({ value: a.id, label: a.name })) },
            { name: 'amount', label: t('pos:field.amount'), type: 'money', required: true },
            { name: 'note', label: t('pos:field.note'), type: 'text', validation: { maxLength: 300 } },
          ]}
        />
      </Drawer>
      <Drawer open={panel === 'close'} onOpenChange={(o) => (o ? undefined : hide())} title={t('pos:shift.close')} description={t('pos:shift.closeBody')}>
        <Form
          schema={shiftCloseBody}
          initialValues={{ countedCash: '', note: '' }}
          toBody={(v) => blankToNull(v)}
          submitLabel={t('pos:shift.close')}
          onCancel={hide}
          onSubmit={async (body) => {
            await end.mutateAsync(body);
            saved();
          }}
          fields={[
            { name: 'countedCash', label: t('pos:shift.counted'), type: 'money', required: true },
            { name: 'note', label: t('pos:field.note'), type: 'text', validation: { maxLength: 500 } },
          ]}
        />
      </Drawer>
    </div>
  );
}
