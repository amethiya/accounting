import { fxRateBody, lutBody } from '@books/shared';
import type { FxRateView, LutView } from '@books/shared';
import { useState } from 'react';

import { useCurrencyOptions } from './fx-helpers.js';
import { listFxRates, listLuts, removeFxRate, removeLut, saveFxRate, saveLut } from '../../shared/api/multicurrency.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { Button, Can, ConfirmAction, Drawer, FormField, PlainTable, Form, RecordTable, SectionCard, Select, col, toast } from '../../shared/ui/index.js';

const ALL = 'all';

/** `/multicurrency/rates`: dated rates, and the letters that allow export without GST. */
export function FxRatesPage() {
  const { t } = useFxTranslation();
  const currencies = useCurrencyOptions();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['currency'] });
  const currency = list.filters.currency ?? ALL;
  const params = { page: list.page, pageSize: list.pageSize, currency };
  const rates = useModuleQuery(['multicurrency', 'rates', params], (signal) => listFxRates(params, signal));
  const letters = useModuleQuery(['multicurrency', 'luts'], listLuts);
  const [adding, setAdding] = useState<'rate' | 'lut' | null>(null);
  const add = { rate: () => setAdding('rate'), lut: () => setAdding('lut') };
  const close = () => setAdding(null);
  const saveRate = useModuleMutation(saveFxRate);
  const dropRate = useModuleMutation(removeFxRate);
  const saveLetter = useModuleMutation(saveLut);
  const dropLetter = useModuleMutation(removeLut);
  const done = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };
  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        title={t('multicurrency:rates.title')}
        description={t('multicurrency:rates.body')}
        actions={
          <Can permission="multicurrency.create">
            <Button type="button" onClick={add.rate}>
              {t('multicurrency:rates.add')}
            </Button>
          </Can>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="max-w-xs">
            <FormField label={t('multicurrency:field.currency')}>
              <Select value={currency} onValueChange={(v) => list.setFilter('currency', v === ALL ? null : v)} options={[{ value: ALL, label: t('multicurrency:rates.allCurrencies') }, ...currencies]} />
            </FormField>
          </div>
          <RecordTable<FxRateView>
            tableId="multicurrency.rates"
            query={rates}
            list={list}
            what={t('multicurrency:rates.title')}
            emptyTitle={t('multicurrency:rates.empty')}
            emptyBody={t('multicurrency:rates.body')}
            columns={[
              col('currency', t('multicurrency:field.currency'), (r) => r.currency, { mobile: 'title' }),
              col('date', t('multicurrency:field.date'), (r) => formatDate(r.onDate), { kind: 'date' }),
              col('rate', t('multicurrency:field.rate'), (r) => r.rate, { kind: 'number' }),
              col('remove', t('common:record.actions'), (r) =>
                r.used ? null : (
                  <Can permission="multicurrency.delete">
                    <ConfirmAction size="sm" variant="secondary" label={t('multicurrency:rates.remove')} body={t('multicurrency:rates.removeBody')} onConfirm={() => dropRate.mutateAsync(r.id)} />
                  </Can>
                ),
              ),
            ]}
          />
        </div>
      </SectionCard>
      <SectionCard
        title={t('multicurrency:lut.title')}
        description={t('multicurrency:lut.body')}
        actions={
          <Can permission="multicurrency.edit">
            <Button type="button" variant="secondary" onClick={add.lut}>
              {t('multicurrency:lut.add')}
            </Button>
          </Can>
        }
      >
        <PlainTable<LutView>
          tableId="multicurrency.luts"
          rows={letters.data?.data ?? []}
          loading={letters.isLoading}
          emptyTitle={t('multicurrency:lut.empty')}
          columns={[
            col('number', t('multicurrency:lut.number'), (l) => l.number, { mobile: 'title' }),
            col('from', t('multicurrency:lut.from'), (l) => formatDate(l.validFrom), { kind: 'date' }),
            col('to', t('multicurrency:lut.to'), (l) => formatDate(l.validTo), { kind: 'date' }),
            col('remove', t('common:record.actions'), (l) =>
              l.used ? null : (
                <Can permission="multicurrency.delete">
                  <ConfirmAction size="sm" variant="secondary" label={t('multicurrency:rates.remove')} onConfirm={() => dropLetter.mutateAsync(l.id)} />
                </Can>
              ),
            ),
          ]}
        />
      </SectionCard>
      <Drawer open={adding === 'rate'} onOpenChange={close} title={t('multicurrency:rates.add')}>
        <Form
          schema={fxRateBody}
          initialValues={{ currency: currency === ALL ? 'USD' : currency, onDate: todayIso(), rate: '' }}
          onCancel={close}
          onSubmit={async (body) => {
            await saveRate.mutateAsync(body);
            done();
          }}
          fields={[
            { name: 'currency', label: t('multicurrency:field.currency'), type: 'select', required: true, options: currencies },
            { name: 'onDate', label: t('multicurrency:field.date'), type: 'date', required: true },
            { name: 'rate', label: t('multicurrency:field.rate'), type: 'text', required: true, validation: { maxLength: 15 } },
          ]}
        />
      </Drawer>
      <Drawer open={adding === 'lut'} onOpenChange={close} title={t('multicurrency:lut.add')}>
        <Form
          schema={lutBody}
          initialValues={{ number: '', validFrom: '', validTo: '' }}
          onCancel={close}
          onSubmit={async (body) => {
            await saveLetter.mutateAsync(body);
            done();
          }}
          fields={[
            { name: 'number', label: t('multicurrency:lut.number'), type: 'text', required: true, validation: { maxLength: 40 }, wide: true },
            { name: 'validFrom', label: t('multicurrency:lut.from'), type: 'date', required: true },
            { name: 'validTo', label: t('multicurrency:lut.to'), type: 'date', required: true },
          ]}
        />
      </Drawer>
    </div>
  );
}
