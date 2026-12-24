import { cashItemBody, cashItemUpdateBody, cashRepeat } from '@books/shared';
import type { CashItemBody, CashItemView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { ZodType, ZodTypeDef } from 'zod';

import { createCashItem, listCashItems, removeCashItem, updateCashItem } from '../../shared/api/cash-plan.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useCashPlanTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, ConfirmDialog, Drawer, PlainTable, Form, SectionCard, col, toast } from '../../shared/ui/index.js';

function ItemForm({ item, onDone }: { item: CashItemView | null; onDone: () => void }) {
  const { t } = useCashPlanTranslation();
  const save = useModuleMutation((body: CashItemBody & { version?: number }) => (item ? updateCashItem(item.id, { ...body, version: item.version }) : createCashItem(body)));
  const schema: ZodType<CashItemBody & { version?: number }, ZodTypeDef, unknown> = item ? cashItemUpdateBody : cashItemBody;
  return (
    <Form
      schema={schema}
      initialValues={{
        name: item?.name ?? '',
        direction: (item?.direction ?? 'out') as string,
        amount: item?.amount ?? '',
        repeat: (item?.repeat ?? 'month') as string,
        startsOn: item?.startsOn ?? todayIso(),
        endsOn: item?.endsOn ?? '',
        ...(item ? { version: item.version } : {}),
      }}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        {
          name: 'name',
          label: t('cashPlan:items.name'),
          type: 'text',
          required: true,
          wide: true,
          validation: { maxLength: 120 },
        },
        {
          name: 'direction',
          label: t('cashPlan:items.direction'),
          type: 'select',
          required: true,
          options: (['in', 'out'] as const).map((v) => ({
            value: v,
            label: t(`cashPlan:items.${v}`),
          })),
        },
        {
          name: 'amount',
          label: t('cashPlan:items.amount'),
          type: 'money',
          required: true,
        },
        {
          name: 'repeat',
          label: t('cashPlan:items.repeat'),
          type: 'select',
          required: true,
          options: cashRepeat.options.map((v) => ({
            value: v,
            label: t(`cashPlan:repeat.${v}`),
          })),
        },
        {
          name: 'startsOn',
          label: t('cashPlan:items.startsOn'),
          type: 'date',
          required: true,
          hint: t('cashPlan:items.startsOnHint'),
        },
        {
          name: 'endsOn',
          label: t('cashPlan:items.endsOn'),
          type: 'date',
          hint: t('cashPlan:items.endsOnHint'),
          show: (v) => v.repeat !== 'once',
        },
      ]}
    />
  );
}

/** What the person adds by hand because no bill says it yet: salaries, rent, tax. */
export function CashItems() {
  const { t } = useCashPlanTranslation();
  const query = useModuleQuery(['cash-plan', 'items'], listCashItems);
  const [editing, setEditing] = useState<CashItemView | 'new' | null>(null);
  const [removing, setRemoving] = useState<CashItemView | null>(null);
  const remove = useModuleMutation((item: CashItemView) => removeCashItem(item.id, item.version));
  const close = () => setEditing(null);

  return (
    <SectionCard
      title={t('cashPlan:items.title')}
      description={t('cashPlan:items.description')}
      actions={
        <Can permission="banking.edit">
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('cashPlan:items.add')}
          </Button>
        </Can>
      }
    >
      {query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('cashPlan:items.title')} />
      ) : (
        <PlainTable<CashItemView>
          tableId="cash-plan.items"
          rows={query.data?.items ?? []}
          loading={query.isLoading}
          emptyTitle={t('cashPlan:items.empty')}
          columns={[
            col('name', t('cashPlan:items.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
            col('direction', t('cashPlan:items.direction'), (r) => t(`cashPlan:items.${r.direction}`), { mobile: 'subtitle' }),
            col('repeat', t('cashPlan:items.repeat'), (r) => t(`cashPlan:repeat.${r.repeat}`)),
            col('next', t('cashPlan:items.next'), (r) => (r.nextOn ? formatDate(r.nextOn) : t('cashPlan:items.over')), { kind: 'date' }),
            col('amount', t('cashPlan:items.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
            col('action', t('cashPlan:items.edit'), (r) => (
              <Can permission="banking.edit">
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>
                    {t('cashPlan:items.edit')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setRemoving(r)}>
                    {t('cashPlan:items.remove')}
                  </Button>
                </div>
              </Can>
            )),
          ]}
        />
      )}
      <Drawer open={editing !== null} onOpenChange={(o) => (o ? undefined : close())} title={t(editing === 'new' ? 'cashPlan:items.add' : 'cashPlan:items.editTitle')}>
        {editing !== null ? <ItemForm item={editing === 'new' ? null : editing} onDone={close} /> : null}
      </Drawer>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => (o ? undefined : setRemoving(null))}
        title={t('cashPlan:items.removeTitle')}
        description={removing ? t('cashPlan:items.removeBody', { name: removing.name }) : undefined}
        confirmLabel={t('cashPlan:items.remove')}
        tone="danger"
        pending={remove.isPending}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove.mutateAsync(removing);
            toast({ tone: 'success', title: t('common:record.saved') });
          } catch (e) {
            toast({ tone: 'danger', title: translateApiError(e) });
          }
          setRemoving(null);
        }}
      />
    </SectionCard>
  );
}
