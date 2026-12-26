import { tradingAccountBody, tradingAccountUpdateBody } from '@books/shared';
import type { TradingAccountBody, TradingAccountUpdateBody, TradingAccountView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { useTradingLines } from './useTradingLines.js';
import { createTradingAccount, updateTradingAccount } from '../../shared/api/trading-accounts.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, Can, Drawer, Form, PlainTable, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/trading-accounts/lines`: the parts of the business that each get a trading account. */
export function TradingLinesPage() {
  const { t } = useTradingAccountsTranslation();
  const query = useTradingLines();
  const [open, setOpen] = useState<TradingAccountView | 'new' | null>(null);
  const create = useModuleMutation(createTradingAccount);
  const update = useModuleMutation(({ id, ...body }: TradingAccountUpdateBody & { id: string }) => updateTradingAccount(id, body));
  const close = () => setOpen(null);
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };
  const name = { name: 'name', label: t('tradingAccounts:line.name'), type: 'text', required: true, validation: { maxLength: 80 } } as const;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('tradingAccounts:line.what')} />;
  return (
    <>
      <PlainTable<TradingAccountView>
        tableId="trading-accounts.lines"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('tradingAccounts:line.emptyTitle')}
        emptyBody={t('tradingAccounts:line.emptyBody')}
        toolbarEnd={
          <Can permission="accounting.edit">
            <Button type="button" onClick={() => setOpen('new')}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('tradingAccounts:line.add')}
            </Button>
          </Can>
        }
        columns={[
          col('name', t('tradingAccounts:line.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('items', t('tradingAccounts:line.items'), (r) => String(r.itemCount), { kind: 'number' }),
          col('ledgers', t('tradingAccounts:line.ledgers'), (r) => String(r.ledgerCount), { kind: 'number' }),
          col('status', t('tradingAccounts:line.status'), (r) => <StatusChip tone={r.status === 'active' ? 'success' : 'neutral'}>{t(`tradingAccounts:line.${r.status}`)}</StatusChip>, { kind: 'status' }),
          col('actions', t('common:record.actions'), (r) => (
            <Can permission="accounting.edit">
              <Button size="sm" variant="secondary" onClick={() => setOpen(r)}>
                {t('tradingAccounts:line.edit')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : close())} title={t(open === 'new' ? 'tradingAccounts:line.add' : 'tradingAccounts:line.one')}>
        {open === 'new' ? (
          <Form
            columns={1}
            schema={tradingAccountBody}
            initialValues={{ name: '' }}
            onCancel={close}
            onSubmit={async (body: TradingAccountBody) => {
              await create.mutateAsync(body);
              saved();
            }}
            fields={[name]}
          />
        ) : open ? (
          <Form
            key={open.id}
            columns={1}
            schema={tradingAccountUpdateBody}
            initialValues={{ name: open.name, status: open.status as string, version: open.version }}
            onCancel={close}
            onSubmit={async (body: TradingAccountUpdateBody) => {
              await update.mutateAsync({ id: open.id, ...body });
              saved();
            }}
            fields={[
              name,
              { name: 'status', label: t('tradingAccounts:line.status'), type: 'select', required: true, options: (['active', 'inactive'] as const).map((v) => ({ value: v, label: t(`tradingAccounts:line.${v}`) })) },
            ]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
