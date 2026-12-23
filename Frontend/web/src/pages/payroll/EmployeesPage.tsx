import type { EmployeeView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { EmployeeForm } from './EmployeeForm.js';
import { createEmployee, listEmployees } from '../../shared/api/payroll.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordTable, SegmentedControl, col, toast } from '../../shared/ui/index.js';

/** `/payroll/employees`: the people who are paid a salary. */
export function EmployeesPage() {
  const { t } = usePayrollTranslation();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = list.filters.show ?? 'working';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['payroll', 'employees', params], (signal) => listEmployees(params, signal));
  const create = useModuleMutation(createEmployee);
  const add = (
    <Can permission="payroll.create">
      <Button type="button" onClick={() => setAdding(true)}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('payroll:employees.new')}
      </Button>
    </Can>
  );
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('payroll:employees.search') }} actions={add}>
        <SegmentedControl
          aria-label={t('payroll:field.status')}
          options={(['working', 'left', 'all'] as const).map((v) => ({ value: v, label: t(`payroll:employment.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'working' ? null : v)}
        />
      </FilterBar>
      <RecordTable<EmployeeView>
        tableId="payroll.employees"
        query={query}
        list={list}
        what={t('payroll:tab.employees')}
        emptyTitle={t('payroll:employees.emptyTitle')}
        emptyBody={t('payroll:employees.emptyBody')}
        onRowClick={(r) => navigate(`/payroll/employees/${r.id}`)}
        columns={[
          col('name', t('payroll:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('code', t('payroll:field.code'), (r) => r.code, { mobile: 'subtitle' }),
          col('designation', t('payroll:field.designation'), (r) => r.designation ?? '—'),
          col('department', t('payroll:field.department'), (r) => r.department ?? '—'),
          col('joined', t('payroll:field.joinedOn'), (r) => formatDate(r.joinedOn), { kind: 'date' }),
          col('pay', t('payroll:field.monthlyPay'), (r) => (r.monthlyPay ? formatMoney(r.monthlyPay) : t('payroll:employees.noPay')), { kind: 'money' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('payroll:employees.new')}>
        <EmployeeForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const employee = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/payroll/employees/${employee.id}`);
          }}
        />
      </Drawer>
    </div>
  );
}
