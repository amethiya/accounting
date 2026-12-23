import type { FxRevaluationView, FxValuedRow } from '@books/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { fxMoney } from './fx-helpers.js';
import { Gain } from './fx.js';
import { getFxOutstanding, listFxRevaluations, undoFxRevaluation, writeFxRevaluation } from '../../shared/api/multicurrency.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Can, ConfirmAction, FormField, Input, PlainTable, ReasonAction, SectionCard, StatCard, StatusChip, VoucherLink, col } from '../../shared/ui/index.js';

/** `/multicurrency/outstanding`: what is unpaid in each currency, its value on a day, and the values written at period ends. */
export function FxOutstandingPage() {
  const { t } = useFxTranslation();
  const navigate = useNavigate();
  const [asOf, setAsOf] = useState(todayIso);
  const valid = isIsoDate(asOf) && asOf <= todayIso();
  const query = useModuleQuery(['multicurrency', 'outstanding', asOf], (signal) => getFxOutstanding(asOf, signal), valid);
  const runs = useModuleQuery(['multicurrency', 'revaluations'], listFxRevaluations);
  const write = useModuleMutation(() => writeFxRevaluation({ asOf }));
  const undo = useModuleMutation((v: { id: string; reason: string }) => undoFxRevaluation(v.id, v.reason));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('multicurrency:tab.outstanding')} />;
  const o = query.data;
  const canWrite = valid && o !== undefined && o.rows.length > 0 && o.missingRates.length === 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-xs">
        <FormField label={t('multicurrency:outstanding.asOf')}>
          <Input type="date" max={todayIso()} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </FormField>
      </div>
      {o && o.missingRates.length > 0 ? <Alert tone="warning" title={t('multicurrency:outstanding.missing', { currencies: o.missingRates.join(', ') })} /> : null}
      {o && o.totals.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {o.totals.map((s) => (
            <StatCard key={`${s.kind}-${s.currency}`} label={t(s.kind === 'invoice' ? 'multicurrency:outstanding.receive' : 'multicurrency:outstanding.pay', { currency: s.currency })} value={fxMoney(s.currency, s.foreignOpen)} description={formatMoney(s.inrNow ?? s.inrOpen)} />
          ))}
        </div>
      ) : null}
      <PlainTable<FxValuedRow>
        tableId="multicurrency.outstanding"
        rows={o?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('multicurrency:outstanding.empty')}
        emptyBody={t('multicurrency:outstanding.emptyBody')}
        onRowClick={(r) => navigate(`/multicurrency/documents/${r.id}`)}
        columns={[
          col('number', t('multicurrency:field.number'), (r) => r.number, { mobile: 'title' }),
          col('party', t('multicurrency:field.party'), (r) => r.party.name, { mobile: 'subtitle' }),
          col('due', t('multicurrency:field.dueDate'), (r) => (r.dueDate ? formatDate(r.dueDate) : '—'), { kind: 'date' }),
          col('open', t('multicurrency:field.open'), (r) => fxMoney(r.currency, r.foreignOpen), { kind: 'money' }),
          col('booked', t('multicurrency:field.openRupees'), (r) => formatMoney(r.inrOpen), { kind: 'money' }),
          col('rate', t('multicurrency:field.dayRate'), (r) => r.rate ?? '—', { kind: 'number' }),
          col('now', t('multicurrency:field.now'), (r) => (r.inrNow ? formatMoney(r.inrNow) : '—'), { kind: 'money' }),
          col('gain', t('multicurrency:field.gain'), (r) => (r.gain ? <Gain amount={r.gain} /> : '—'), { kind: 'money' }),
        ]}
      />
      <SectionCard
        title={t('multicurrency:value.title')}
        description={t('multicurrency:value.body')}
        actions={
          canWrite ? (
            <Can permission="multicurrency.approve">
              <ConfirmAction label={t('multicurrency:value.write', { date: formatDate(asOf) })} body={t('multicurrency:value.confirm')} onConfirm={() => write.mutateAsync(undefined)} />
            </Can>
          ) : null
        }
      >
        <PlainTable<FxRevaluationView>
          tableId="multicurrency.values"
          rows={runs.data?.data ?? []}
          loading={runs.isLoading}
          emptyTitle={t('multicurrency:value.empty')}
          columns={[
            col('asOf', t('multicurrency:outstanding.asOf'), (r) => formatDate(r.asOf), { kind: 'date', mobile: 'title' }),
            col('gain', t('multicurrency:field.gain'), (r) => <Gain amount={r.gain} />, { kind: 'money' }),
            col('documents', t('multicurrency:value.documents'), (r) => r.documents, { kind: 'number' }),
            col('by', t('multicurrency:value.by'), (r) => r.by),
            col('entry', t('multicurrency:value.entry'), (r) => <VoucherLink id={r.voucherId} />),
            col('reversal', t('multicurrency:value.reversal'), (r) => <VoucherLink id={r.reversalVoucherId} />),
            col('undo', t('common:record.actions'), (r) =>
              r.undone ? (
                <StatusChip tone="neutral">{t('multicurrency:state.undone')}</StatusChip>
              ) : r.canUndo ? (
                <Can permission="multicurrency.approve">
                  <ReasonAction size="sm" label={t('multicurrency:doc.undo')} body={t('multicurrency:value.undoBody')} onSubmit={(reason) => undo.mutateAsync({ id: r.id, reason })} />
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>
    </div>
  );
}
