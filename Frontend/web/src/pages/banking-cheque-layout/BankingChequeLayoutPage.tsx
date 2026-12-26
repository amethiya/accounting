import { chequeLayout, DEFAULT_CHEQUE_LAYOUT, type ChequeLayout } from '@books/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { ChequePreview } from './ChequePreview.js';
import { useBankingDefaults } from '../../entities/banking-document/index.js';
import { fetchChequeSample, getChequeLayout, saveChequeLayout } from '../../shared/api/printing.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useBankingTranslation } from '../../shared/i18n/index.js';
import { printPdf } from '../../shared/lib/print.js';
import { Alert, ApiErrorState, Button, EmptyState, FormField, Input, SectionCard, Select, Skeleton, toast } from '../../shared/ui/index.js';

/** The boxes of the form, in the order a person reads a cheque. A path names one number of the layout. */
const GROUPS = {
  leaf: ['width', 'height', 'fontSize'],
  date: ['date.x', 'date.y', 'date.spacing'],
  payee: ['payee.x', 'payee.y', 'payee.width'],
  words: ['words.x', 'words.y', 'words.width', 'words.secondX', 'words.lineGap'],
  amount: ['amount.x', 'amount.y'],
  crossing: ['crossing.x', 'crossing.y'],
} as const;
type Path = (typeof GROUPS)[keyof typeof GROUPS][number];
type Values = Record<Path, string>;
const PATHS = Object.values(GROUPS).flat() as Path[];
/** The label of a number is the same wherever it stands: `x` is always "From the left". */
const nameOf = (path: Path) => (path.split('.')[1] ?? path) as 'width' | 'height' | 'fontSize' | 'x' | 'y' | 'spacing' | 'secondX' | 'lineGap';

const toValues = (layout: ChequeLayout): Values =>
  Object.fromEntries(PATHS.map((path) => [path, String(path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], layout))])) as Values;

function toLayout(values: Values) {
  const layout: Record<string, unknown> = {};
  for (const path of PATHS) {
    const value = values[path].trim() === '' ? NaN : Number(values[path]);
    const [group, key] = path.split('.') as [string, string | undefined];
    if (key) layout[group] = { ...(layout[group] as object | undefined), [key]: value };
    else layout[group] = value;
  }
  return chequeLayout.safeParse(layout);
}

/** `/banking/cheque-layout` (T-6509): where each thing goes on the cheques of one bank account, with a preview to scale and a trial print. */
export function BankingChequeLayoutPage() {
  const { t } = useBankingTranslation();
  const [search, setSearch] = useSearchParams();
  const defaults = useBankingDefaults();
  if (defaults.error) return <ApiErrorState error={defaults.error} onRetry={() => void defaults.refetch()} what={t('banking:chequeLayout.what')} />;
  if (!defaults.data) return <Skeleton className="h-64 w-full" />;
  const accounts = defaults.data.cashBankLedgers.flatMap((l) => (l.bankAccount ? [l.bankAccount] : []));
  const account = accounts.find((a) => a.id === search.get('account')) ?? accounts[0];
  if (!account) return <EmptyState title={t('banking:chequeLayout.none')} description={t('banking:chequeLayout.noneHint')} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-text-muted">{t('banking:chequeLayout.description')}</p>
      <FormField label={t('banking:chequeLayout.account')} className="max-w-sm">
        <Select value={account.id} onValueChange={(id) => setSearch({ account: id }, { replace: true })} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
      </FormField>
      <LayoutForm key={account.id} bankAccountId={account.id} />
    </div>
  );
}

function LayoutForm({ bankAccountId }: { bankAccountId: string }) {
  const { t } = useBankingTranslation();
  const canEdit = usePermission('banking.edit');
  const canPrint = usePermission('banking.print');
  const query = useModuleQuery(['banking', 'cheque-layout', bankAccountId], (signal) => getChequeLayout(bankAccountId, signal));
  const save = useModuleMutation(saveChequeLayout);
  const sample = useModuleMutation((layout: ChequeLayout) => printPdf(() => fetchChequeSample(layout)));
  const [values, setValues] = useState<Values>(() => toValues(DEFAULT_CHEQUE_LAYOUT));
  const [shown, setShown] = useState<ChequeLayout>(DEFAULT_CHEQUE_LAYOUT);
  const loaded = query.data?.bankAccountId === bankAccountId ? query.data.layout : undefined;
  useEffect(() => {
    if (!loaded) return;
    setValues(toValues(loaded));
    setShown(loaded);
  }, [loaded]);

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('banking:chequeLayout.what')} />;
  if (!loaded) return <Skeleton className="h-64 w-full" />;

  const parsed = toLayout(values);
  const wrong = new Set(parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.')));
  const change = (next: Values) => {
    setValues(next);
    const layout = toLayout(next);
    if (layout.success) setShown(layout.data);
  };
  const problem = save.error ?? sample.error;

  async function submit() {
    if (!parsed.success) return;
    try {
      await save.mutateAsync({ bankAccountId, layout: parsed.data });
      toast({ tone: 'success', title: t('banking:chequeLayout.saved') });
    } catch {
      // Shown above the form.
    }
  }

  return (
    <form
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <SectionCard title={t('banking:chequeLayout.previewTitle')} description={t('banking:chequeLayout.previewHint')} className="lg:sticky lg:top-4">
        <div className="flex flex-col gap-3">
          <ChequePreview
            layout={shown}
            label={t('banking:chequeLayout.previewLabel')}
            sample={{ payee: t('banking:chequeLayout.sample.payee'), words: t('banking:chequeLayout.sample.words'), amount: t('banking:chequeLayout.sample.amount'), crossing: t('banking:chequeLayout.sample.crossing') }}
          />
          {canPrint ? (
            <Button type="button" variant="outline" className="self-start" loading={sample.isPending} disabled={!parsed.success} onClick={() => parsed.success && sample.mutate(parsed.data)}>
              {t('banking:chequeLayout.trial')}
            </Button>
          ) : null}
          <p className="text-sm text-text-muted">{t('banking:chequeLayout.trialHint')}</p>
        </div>
      </SectionCard>
      <SectionCard title={t('banking:chequeLayout.title')} description={t('banking:chequeLayout.measure')}>
        <div className="flex flex-col gap-5">
          {problem ? <Alert tone="danger" title={translateApiError(problem)} /> : null}
          {(Object.keys(GROUPS) as Array<keyof typeof GROUPS>).map((group) => (
            <fieldset key={group} className="flex flex-col gap-2">
              <legend className="text-sm font-semibold">{t(`banking:chequeLayout.group.${group}`)}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {GROUPS[group].map((path) => (
                  <FormField key={path} label={t(`banking:chequeLayout.field.${nameOf(path)}`)} error={wrong.has(path) ? t('banking:chequeLayout.outOfRange') : ''}>
                    <Input type="number" step="0.5" inputMode="decimal" disabled={!canEdit} value={values[path]} onChange={(e) => change({ ...values, [path]: e.target.value })} />
                  </FormField>
                ))}
              </div>
            </fieldset>
          ))}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={save.isPending} disabled={!parsed.success}>
                {t('banking:chequeLayout.save')}
              </Button>
              <Button type="button" variant="outline" onClick={() => change(toValues(DEFAULT_CHEQUE_LAYOUT))}>
                {t('banking:chequeLayout.reset')}
              </Button>
            </div>
          ) : null}
        </div>
      </SectionCard>
    </form>
  );
}
