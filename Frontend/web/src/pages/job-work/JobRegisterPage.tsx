import { JOB_SIDES } from '@books/shared';
import type { JobRegister, JobSide } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { getJobRegister } from '../../shared/api/job-work.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, FormField, Input, PlainTable, SegmentedControl, col } from '../../shared/ui/index.js';

type Row = JobRegister['rows'][number];
const ENDS = ['from', 'to'] as const;

/** `/job-work/register`: every movement of job work goods in a period, for the books and for an officer who asks. */
export function JobRegisterPage() {
  const { t } = useJobWorkTranslation();
  const [side, setSide] = useState<JobSide>('sent');
  const [range, setRange] = useState({ from: `${todayIso().slice(0, 7)}-01`, to: todayIso() });
  const valid = isIsoDate(range.from) && isIsoDate(range.to) && range.from <= range.to;
  const query = useModuleQuery(['job-work', 'register', side, range], (signal) => getJobRegister({ side, ...range }, signal), valid);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('jobWork:tab.register')} />;
  const what = (r: Row) => (r.kind === 'finish' ? t(`jobWork:role.${r.role}`) : r.kind === 'deliver' ? t('jobWork:step.received.deliver.done') : t(`jobWork:step.${side}.${r.kind}.done`));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedControl aria-label={t('jobWork:field.side')} options={JOB_SIDES.map((s) => ({ value: s, label: t(`jobWork:side.${s}`) }))} value={side} onValueChange={(v) => setSide(JOB_SIDES.find((s) => s === v) ?? 'sent')} />
        {ENDS.map((end) => (
          <FormField key={end} label={t(`jobWork:register.${end}`)}>
            <Input type="date" value={range[end]} onChange={(e) => setRange((p) => ({ ...p, [end]: e.target.value }))} />
          </FormField>
        ))}
      </div>
      <PlainTable<Row>
        tableId="job-work.register"
        rows={query.data?.rows ?? []}
        loading={query.isLoading}
        emptyTitle={t('jobWork:register.empty')}
        columns={[
          col('date', t('jobWork:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('what', t('jobWork:step.what'), what, { mobile: 'title' }),
          col('party', t('jobWork:field.party'), (r) => r.party.name, { mobile: 'subtitle' }),
          col('order', t('jobWork:field.code'), (r) => (
            <Link className="text-primary hover:underline" to={`/job-work/orders/${r.order.id}`}>
              {r.order.code}
            </Link>
          )),
          col('challan', t('jobWork:field.challan'), (r) => r.challanNumber ?? r.reference ?? '—'),
          col('item', t('common:record.item'), (r) => r.item.name),
          col('quantity', t('common:record.quantity'), (r) => `${formatQuantity(r.quantity)} ${r.unit}`, { kind: 'number' }),
          col('lost', t('jobWork:field.lost'), (r) => formatQuantity(r.lost), { kind: 'number' }),
        ]}
      />
    </div>
  );
}
