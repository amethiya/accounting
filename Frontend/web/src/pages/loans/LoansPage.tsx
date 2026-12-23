import { loanBody } from '@books/shared';
import type { LoanListQuery, LoanView } from '@books/shared';
import { AlertTriangle, CalendarClock, Landmark, Layers, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { LedgerCombobox } from '../../entities/ledger/index.js';
import type { LedgerOption } from '../../entities/ledger/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { createLoan, getLoanSummary, listLoans } from '../../shared/api/loans.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useLoansTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, Form, RecordTable, SegmentedControl, StatCard, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/loans/list`: every loan with what is left to pay and the next instalment. */
export function LoansPage() {
  const { t } = useLoansTranslation();
  const navigate = useNavigate();
  const canPost = usePermission('loans.approve');
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show'] });
  const status = (list.filters.show ?? 'active') as LoanListQuery['status'];
  const [adding, setAdding] = useState(false);
  const summary = useModuleQuery(['loans', 'summary'], getLoanSummary);
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status };
  const query = useModuleQuery(['loans', 'list', params], (signal) => listLoans(params, signal));
  const create = useModuleMutation(createLoan);
  const s = summary.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="primary" icon={Layers} label={t('loans:summary.count')} value={String(s?.activeCount ?? 0)} loading={summary.isLoading} />
        <StatCard tone="info" icon={Landmark} label={t('loans:summary.outstanding')} value={formatMoney(s?.outstanding ?? '0')} loading={summary.isLoading} />
        <StatCard tone="warning" icon={CalendarClock} label={t('loans:summary.due')} value={formatMoney(s?.dueIn30Days ?? '0')} loading={summary.isLoading} />
        <StatCard tone="danger" icon={AlertTriangle} label={t('loans:summary.overdue')} value={String(s?.overdueCount ?? 0)} loading={summary.isLoading} />
      </div>
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('loans:list.search') }}
        actions={
          <Can permission="loans.create">
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('loans:list.new')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl
          aria-label={t('loans:field.status')}
          options={(['active', 'closed', 'all'] as const).map((v) => ({ value: v, label: t(`loans:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'active' ? null : v)}
        />
      </FilterBar>
      <RecordTable<LoanView>
        tableId="loans.list"
        query={query}
        list={list}
        what={t('loans:what')}
        emptyTitle={t('loans:list.emptyTitle')}
        emptyBody={t('loans:list.emptyBody')}
        onRowClick={(row) => navigate(`/loans/list/${row.id}`)}
        columns={[
          col('name', t('loans:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('lender', t('loans:field.lender'), (r) => r.lender?.name ?? '—', { mobile: 'subtitle' }),
          col('rate', t('loans:field.annualRate'), (r) => `${r.annualRate}%`, { kind: 'number' }),
          col('emi', t('loans:field.emi'), (r) => formatMoney(r.emi), { kind: 'money' }),
          col('next', t('loans:field.next'), (r) => (r.nextDueDate ? formatDate(r.nextDueDate) : '—'), { kind: 'date' }),
          col('outstanding', t('loans:field.outstanding'), (r) => formatMoney(r.outstanding), { kind: 'money' }),
          col('status', t('loans:field.status'), (r) => <StatusChip tone={r.status === 'active' ? 'info' : 'success'}>{t(`loans:status.${r.status}`)}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} size="lg" title={t('loans:list.new')}>
        <Form
          schema={loanBody}
          initialValues={{
            name: '',
            kind: 'business' as string,
            lenderId: null as PartyOption | null,
            accountNumber: '',
            principal: '',
            annualRate: '',
            months: '',
            emi: '',
            startDate: todayIso(),
            firstDueDate: '',
            secured: true,
            ledgerId: null as LedgerOption | null,
            receivedInLedgerId: '',
            notes: '',
          }}
          // The two accounts belong to a business loan only.
          derive={(patch) => (patch.kind === 'personal' ? { ...patch, ledgerId: null, receivedInLedgerId: '' } : patch)}
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            const created = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/loans/list/${created.id}`);
          }}
          fields={[
            { name: 'name', label: t('loans:field.name'), type: 'text', required: true, validation: { maxLength: 120 } },
            { name: 'kind', label: t('loans:field.kind'), type: 'select', required: true, options: (['business', 'personal'] as const).map((v) => ({ value: v, label: t(`loans:kind.${v}`) })) },
            { name: 'principal', label: t('loans:field.principal'), type: 'money', required: true, hint: t('loans:hint.principal') },
            { name: 'annualRate', label: t('loans:field.annualRate'), type: 'rate', required: true },
            { name: 'months', label: t('loans:field.months'), type: 'number', required: true, validation: { maxLength: 3 } },
            { name: 'emi', label: t('loans:field.emi'), type: 'money', hint: t('loans:hint.emi') },
            { name: 'startDate', label: t('loans:field.startDate'), type: 'date', required: true },
            { name: 'firstDueDate', label: t('loans:field.firstDueDate'), type: 'date', required: true },
            { name: 'lenderId', label: t('loans:field.lender'), type: 'custom', render: ({ value, onChange }) => <PartySelect value={value as PartyOption | null} onChange={onChange} /> },
            { name: 'accountNumber', label: t('loans:field.accountNumber'), type: 'text', validation: { maxLength: 60 } },
            {
              name: 'receivedInLedgerId',
              label: t('loans:field.receivedIn'),
              type: 'custom',
              hint: t('loans:hint.receivedIn'),
              show: (v) => canPost && v.kind === 'business',
              render: ({ value, onChange }) => <CashBankSelect optional value={value as string} onChange={onChange} />,
            },
            {
              name: 'ledgerId',
              label: t('loans:field.ledger'),
              type: 'custom',
              hint: t('loans:hint.ledger'),
              show: (v) => v.kind === 'business',
              render: ({ value, onChange }) => <LedgerCombobox clearable value={value as LedgerOption | null} onChange={onChange} />,
            },
            { name: 'secured', label: t('loans:field.secured'), type: 'checkbox', show: (v) => v.kind === 'business' },
            { name: 'notes', label: t('loans:field.notes'), type: 'textarea' },
          ]}
        />
      </Drawer>
    </div>
  );
}
