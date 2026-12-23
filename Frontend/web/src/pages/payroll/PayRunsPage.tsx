import { payrollRunBody } from '@books/shared';
import type { PayrollRunView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { createPayRun, listPayRuns } from '../../shared/api/payroll.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatMonth, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, Drawer, PlainTable, RecordForm, StatusChip, col } from '../../shared/ui/index.js';

/** `/payroll/runs`: one line per month. */
export function PayRunsPage() {
  const { t, i18n } = usePayrollTranslation();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const query = useModuleQuery(['payroll', 'runs'], listPayRuns);
  const create = useModuleMutation(createPayRun);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:tab.runs')} />;
  return (
    <div className="flex flex-col gap-4">
      <Can permission="payroll.create">
        <Button className="self-end" onClick={() => setStarting(true)}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('payroll:runs.new')}
        </Button>
      </Can>
      <PlainTable<PayrollRunView>
        tableId="payroll.runs"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('payroll:runs.emptyTitle')}
        emptyBody={t('payroll:runs.emptyBody')}
        onRowClick={(r) => navigate(`/payroll/runs/${r.id}`)}
        columns={[
          col('month', t('payroll:field.month'), (r) => <span className="font-medium">{formatMonth(r.month, i18n.language)}</span>, { mobile: 'title' }),
          col('people', t('payroll:runs.people'), (r) => String(r.people), { kind: 'number' }),
          col('gross', t('payroll:runs.gross'), (r) => formatMoney(r.gross), { kind: 'money' }),
          col('net', t('payroll:runs.net'), (r) => formatMoney(r.net), { kind: 'money' }),
          col('unpaid', t('payroll:runs.unpaid'), (r) => formatMoney(r.unpaid), { kind: 'money' }),
          col('status', t('payroll:field.status'), (r) => <StatusChip tone={r.status === 'approved' ? 'success' : 'neutral'}>{t(`payroll:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={starting} onOpenChange={setStarting} size="sm" title={t('payroll:runs.new')}>
        <RecordForm
          columns={1}
          schema={payrollRunBody}
          initial={{ month: todayIso().slice(0, 7) }}
          submitLabel={t('payroll:runs.new')}
          onCancel={() => setStarting(false)}
          onSubmit={async (body) => navigate(`/payroll/runs/${(await create.mutateAsync(body)).id}`)}
          fields={[{ name: 'month', label: t('payroll:field.month'), kind: 'month', required: true }]}
        />
      </Drawer>
    </div>
  );
}
