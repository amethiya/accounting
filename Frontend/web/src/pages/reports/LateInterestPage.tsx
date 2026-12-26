import { lateInterestSide, lateInterestTermBody } from '@books/shared';
import type { LateInterestResponse, LateInterestRow, LateInterestSide, LateInterestTerm } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { DocNumberCell } from './registerCells.js';
import { RegisterFrame } from './RegisterFrame.js';
import { useRegisterUrl } from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { useLateInterest } from '../../entities/report/index.js';
import { listLateInterestTerms, removeLateInterestTerm, saveLateInterestTerm } from '../../shared/api/late-interest.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, Can, ConfirmDialog, Drawer, EmptyState, FadeIn, Form, Label, PlainTable, SectionCard, SegmentedControl, col, toast } from '../../shared/ui/index.js';
import { RegisterPartyFilter } from '../../widgets/register-table/index.js';
import { ReportTable } from '../../widgets/report-viewer/index.js';
import type { ReportTableColumn, ReportTableRow } from '../../widgets/report-viewer/index.js';

/** `/reports/late-payment-interest` (T-6703): what late bills would cost at the company's own yearly rate. Nothing is posted. */
export function LateInterestPage() {
  return (
    <ReportGate reportKey="late_payment_interest">
      <LateInterestBody />
    </ReportGate>
  );
}

const DOCUMENT_LINK = {
  sales_invoice: { base: '/sales/invoices', permission: 'sales.view' },
  purchase_bill: { base: '/purchase/bills', permission: 'purchase.view' },
  expense: { base: '/expenses', permission: 'expenses.view' },
} as const;
const SIDE_KEY: Record<LateInterestSide, string> = { receivable: 'sales.view', payable: 'purchase.view' };
/** `18.0000` as `18`. */
const plain = (rate: string): string => (rate.includes('.') ? rate.replace(/\.?0+$/, '') : rate);

// ---------------------------------------------------------------- rates

function RateForm({ side, term, everyone, onDone }: { side: LateInterestSide; term: LateInterestTerm | null; everyone: boolean; onDone: () => void }) {
  const { t } = useAppTranslation('reports');
  const { t: tc } = useAppTranslation('common');
  const save = useModuleMutation(saveLateInterestTerm);
  return (
    <Form
      schema={lateInterestTermBody}
      initialValues={{
        party: (term?.partyId ? { id: term.partyId, name: term.partyName ?? '' } : null) as PartyOption | null,
        annualRate: term ? plain(term.annualRate) : '',
        freeDays: String(term?.freeDays ?? 0),
      }}
      toBody={(v) => ({ side, partyId: v.party?.id ?? null, annualRate: v.annualRate, freeDays: v.freeDays === '' ? null : Number(v.freeDays), version: term?.version ?? 0 })}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: tc('record.saved') });
        onDone();
      }}
      fields={[
        {
          name: 'party',
          label: t(`lateInterest.party.${side}`),
          type: 'custom',
          required: true,
          wide: true,
          show: () => !everyone,
          render: ({ value, onChange }) => (
            <PartySelect
              value={value as PartyOption | null}
              onChange={onChange}
              type={side === 'receivable' ? 'customer' : 'supplier'}
              disabled={term !== null}
              aria-label={t(`lateInterest.party.${side}`)}
            />
          ),
        },
        { name: 'annualRate', label: t('lateInterest.rate'), type: 'percent', required: true, hint: t('lateInterest.rateHint') },
        { name: 'freeDays', label: t('lateInterest.freeDays'), type: 'number', required: true, validation: { maxLength: 3 }, hint: t('lateInterest.freeDaysHint') },
      ]}
    />
  );
}

function Rates({ side }: { side: LateInterestSide }) {
  const { t } = useAppTranslation('reports');
  const { t: tc } = useAppTranslation('common');
  const query = useModuleQuery(['late-interest', 'terms'], listLateInterestTerms);
  const [editing, setEditing] = useState<{ term: LateInterestTerm | null; everyone: boolean } | null>(null);
  const [removing, setRemoving] = useState<LateInterestTerm | null>(null);
  const remove = useModuleMutation((term: LateInterestTerm) => removeLateInterestTerm(term.id, term.version));
  const terms = (query.data?.items ?? []).filter((r) => r.side === side);
  const everyone = terms.find((r) => r.partyId === null);
  const close = () => setEditing(null);

  return (
    <SectionCard
      title={t('lateInterest.rates')}
      description={t('lateInterest.ratesHint')}
      actions={
        <Can permission="accounting.edit">
          <div className="flex flex-wrap gap-2">
            {everyone ? null : <Button onClick={() => setEditing({ term: null, everyone: true })}>{t('lateInterest.setForAll')}</Button>}
            <Button variant="secondary" onClick={() => setEditing({ term: null, everyone: false })}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t(`lateInterest.addOne.${side}`)}
            </Button>
          </div>
        </Can>
      }
    >
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('lateInterest.rates')} />
      ) : (
        <PlainTable<LateInterestTerm>
          tableId="late-interest.terms"
          rows={terms}
          loading={query.isLoading}
          emptyTitle={t('lateInterest.noRates')}
          columns={[
            col('party', t('lateInterest.appliesTo'), (r) => <span className="font-medium">{r.partyId ? r.partyName : t(`lateInterest.everyone.${side}`)}</span>, { mobile: 'title' }),
            col('rate', t('lateInterest.rate'), (r) => `${plain(r.annualRate)}%`, { kind: 'number' }),
            col('freeDays', t('lateInterest.freeDays'), (r) => String(r.freeDays), { kind: 'number' }),
            col('action', t('lateInterest.change'), (r) => (
              <Can permission="accounting.edit">
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing({ term: r, everyone: r.partyId === null })}>
                    {t('lateInterest.change')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setRemoving(r)}>
                    {t('lateInterest.remove')}
                  </Button>
                </div>
              </Can>
            )),
          ]}
        />
      )}
      <Drawer open={editing !== null} onOpenChange={(o) => (o ? undefined : close())} title={t('lateInterest.formTitle')}>
        {editing ? <RateForm side={side} term={editing.term} everyone={editing.everyone} onDone={close} /> : null}
      </Drawer>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => (o ? undefined : setRemoving(null))}
        title={t('lateInterest.removeTitle')}
        description={removing ? t(removing.partyId ? 'lateInterest.removeOne' : 'lateInterest.removeAll', { name: removing.partyName ?? '' }) : undefined}
        confirmLabel={t('lateInterest.remove')}
        tone="danger"
        pending={remove.isPending}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove.mutateAsync(removing);
            toast({ tone: 'success', title: tc('record.saved') });
          } catch (e) {
            toast({ tone: 'danger', title: translateApiError(e) });
          }
          setRemoving(null);
        }}
      />
    </SectionCard>
  );
}

// ---------------------------------------------------------------- the report

type Line = Partial<LateInterestRow> & { name: string } & Record<string, unknown>;

function rowsOf(data: LateInterestResponse, t: ReturnType<typeof useAppTranslation<'reports'>>['t']): ReportTableRow<Line>[] {
  const out: ReportTableRow<Line>[] = [];
  for (const p of data.parties) {
    out.push({ id: p.partyId, kind: 'subtotal', data: { name: p.partyName, interest: p.interest } });
    for (const r of data.rows.filter((x) => x.partyId === p.partyId)) {
      out.push({ id: r.targetId, kind: 'data', depth: 1, data: { ...r, name: r.number ?? '' } });
      // The days are only split when part of the bill was paid on the way.
      if (r.periods.length > 1) {
        for (const s of r.periods) {
          out.push({
            id: `${r.targetId}-${s.from}`,
            kind: 'data',
            depth: 2,
            data: { name: t('lateInterest.stretch', { from: formatDate(s.from), to: formatDate(s.to) }), unpaid: s.balance, days: s.days, interest: s.interest },
          });
        }
      }
    }
  }
  out.push({ id: 'total', kind: 'total', data: { name: t('lateInterest.total', { count: data.totals.bills }), interest: data.totals.interest } });
  return out;
}

function LateInterestBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const maySell = usePermission(SIDE_KEY.receivable);
  const mayBuy = usePermission(SIDE_KEY.payable);
  const wanted = u.oneOf('side', lateInterestSide.options);
  // The side a person may not see is never asked for.
  const side: LateInterestSide = maySell && (wanted !== 'payable' || !mayBuy) ? 'receivable' : 'payable';
  const partyId = u.choice('partyId');
  const params = { ...reg.range, side, ...(partyId ? { partyId } : {}) };
  const query = useLateInterest(params, reg.enabled);
  const data = query.data;

  const columns: ReportTableColumn<Line>[] = [
    {
      key: 'name',
      header: t('lateInterest.col.party'),
      render: ({ data: r }) => {
        if (!r.targetType) return r.name;
        const link = DOCUMENT_LINK[r.targetType];
        return <DocNumberCell to={`${link.base}/${r.targetId ?? ''}`} permission={link.permission} number={r.number ?? null} />;
      },
    },
    { key: 'dueDate', header: t('lateInterest.col.dueDate'), kind: 'date' },
    { key: 'billAmount', header: t('lateInterest.col.billAmount'), kind: 'money' },
    { key: 'unpaid', header: t('lateInterest.col.unpaid'), kind: 'money' },
    { key: 'annualRate', header: t('lateInterest.col.rate'), align: 'right', render: ({ data: r }) => (r.annualRate ? `${plain(r.annualRate)}%` : null) },
    { key: 'days', header: t('lateInterest.col.days'), kind: 'count' },
    { key: 'interest', header: t('lateInterest.col.interest'), kind: 'money' },
  ];

  return (
    <RegisterFrame
      reportKey="late_payment_interest"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('lateInterest.side'), value: t(`lateInterest.${side}`) }]}
      filters={
        <>
          {maySell && mayBuy ? (
            <div className="flex flex-col gap-1">
              <Label>{t('lateInterest.side')}</Label>
              <SegmentedControl
                aria-label={t('lateInterest.side')}
                options={lateInterestSide.options.map((v) => ({ value: v, label: t(`lateInterest.${v}`) }))}
                value={side}
                onValueChange={(v) =>
                  u.update((next) => {
                    next.set('side', v);
                    next.delete('partyId');
                  })
                }
              />
            </div>
          ) : null}
          <RegisterPartyFilter role={side === 'receivable' ? 'customer' : 'supplier'} value={partyId} onChange={(v) => u.setChoice('partyId', v)} />
        </>
      }
    >
      {data ? (
        <FadeIn className="flex flex-col gap-5">
          <p className="text-sm text-text-muted">{t('lateInterest.hint')}</p>
          {data.rows.length > 0 ? (
            <ReportTable<Line> caption={t('items.late_payment_interest.title')} columns={columns} rows={rowsOf(data, t)} />
          ) : (
            <EmptyState
              title={t(data.ratesSet ? 'lateInterest.empty' : 'lateInterest.setRateFirst')}
              description={t(data.ratesSet ? 'lateInterest.emptyBody' : 'lateInterest.setRateFirstBody')}
            />
          )}
          <Rates side={side} />
        </FadeIn>
      ) : null}
    </RegisterFrame>
  );
}
