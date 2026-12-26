import { YARD_CHARGE_BASES, YARD_SIDES, YARD_TREATMENTS, yardChargeBody, yardChargeUpdateBody } from '@books/shared';
import type { YardChargeBody, YardChargeUpdateBody, YardChargeView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { LedgerCombobox } from '../../entities/ledger/index.js';
import type { LedgerOption } from '../../entities/ledger/index.js';
import { createYardCharge, listYardCharges, updateYardCharge } from '../../shared/api/market-yard.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, Button, Can, Drawer, Form, PlainTable, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/market-yard/charges`: commission, market fee, labour and the rest, with the rates this yard uses. */
export function YardChargesPage() {
  const { t } = useMarketYardTranslation();
  const query = useModuleQuery(['market-yard', 'charges'], listYardCharges);
  const [open, setOpen] = useState<YardChargeView | 'new' | null>(null);
  const create = useModuleMutation(createYardCharge);
  const update = useModuleMutation(({ id, ...body }: YardChargeUpdateBody & { id: string }) => updateYardCharge(id, body));
  const close = () => setOpen(null);
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };
  const name = { name: 'name', label: t('marketYard:charges.name'), type: 'text', required: true, validation: { maxLength: 60 } } as const;
  const basis = { name: 'basis', label: t('marketYard:charges.basis'), type: 'select', required: true, options: YARD_CHARGE_BASES.map((v) => ({ value: v, label: t(`marketYard:basis.${v}`) })) } as const;
  const rate = { name: 'rate', label: t('marketYard:charges.rate'), type: 'quantity', required: true } as const;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('marketYard:charges.what')} />;
  return (
    <>
      <PlainTable<YardChargeView>
        tableId="market-yard.charges"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('marketYard:charges.emptyTitle')}
        emptyBody={t('marketYard:charges.emptyBody')}
        toolbarEnd={
          <Can permission="sales.edit">
            <Button type="button" onClick={() => setOpen('new')}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('marketYard:charges.add')}
            </Button>
          </Can>
        }
        columns={[
          col('name', t('marketYard:charges.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('side', t('marketYard:charges.side'), (r) => t(`marketYard:side.${r.side}`), { mobile: 'subtitle' }),
          col('rate', t('marketYard:charges.rate'), (r) => formatQuantity(r.rate), { kind: 'number' }),
          col('basis', t('marketYard:charges.basis'), (r) => t(`marketYard:basis.${r.basis}`)),
          col('treatment', t('marketYard:charges.treatment'), (r) => t(`marketYard:treatmentShort.${r.treatment}`)),
          col('ledger', t('marketYard:charges.ledger'), (r) => r.ledger.name),
          col('status', t('marketYard:charges.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(`marketYard:charges.${r.status}`)}</StatusChip>, { kind: 'status' }),
          col('actions', t('common:record.actions'), (r) => (
            <Can permission="sales.edit">
              <Button size="sm" variant="secondary" onClick={() => setOpen(r)}>
                {t('common:actions.edit')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : close())} title={t(open === 'new' ? 'marketYard:charges.add' : 'marketYard:charges.edit')}>
        {open === 'new' ? (
          <Form
            columns={1}
            schema={yardChargeBody}
            initialValues={{ name: '', side: 'buyer' as string, basis: 'percent' as string, rate: '', treatment: 'income' as string, ledgerId: null as LedgerOption | null }}
            onCancel={close}
            onSubmit={async (body: YardChargeBody) => {
              await create.mutateAsync(body);
              saved();
            }}
            fields={[
              name,
              { name: 'side', label: t('marketYard:charges.side'), type: 'segmented', required: true, options: YARD_SIDES.map((v) => ({ value: v, label: t(`marketYard:side.${v}`) })) },
              basis,
              rate,
              { name: 'treatment', label: t('marketYard:charges.treatment'), type: 'select', required: true, options: YARD_TREATMENTS.map((v) => ({ value: v, label: t(`marketYard:treatment.${v}`) })) },
              { name: 'ledgerId', label: t('marketYard:charges.ledger'), type: 'custom', hint: t('marketYard:charges.ledgerHint'), render: ({ value, onChange }) => <LedgerCombobox clearable value={value as LedgerOption | null} onChange={onChange} /> },
            ]}
          />
        ) : open ? (
          <Form
            key={open.id}
            columns={1}
            schema={yardChargeUpdateBody}
            initialValues={{ name: open.name, basis: open.basis as string, rate: open.rate, status: open.status as string, version: open.version }}
            notice={<p className="text-sm text-text-muted">{t('marketYard:charges.fixedNote')}</p>}
            onCancel={close}
            onSubmit={async (body: YardChargeUpdateBody) => {
              await update.mutateAsync({ id: open.id, ...body });
              saved();
            }}
            fields={[name, basis, rate, { name: 'status', label: t('marketYard:charges.status'), type: 'select', required: true, options: (['active', 'inactive'] as const).map((v) => ({ value: v, label: t(`marketYard:charges.${v}`) })) }]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
