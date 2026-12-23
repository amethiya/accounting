import type { BudgetDetailView, BudgetListResponse } from '@books/shared';
import { Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';

import { monthLabel, useSaveBudget } from '../../../entities/budget/index.js';
import { useCostCentreOptions } from '../../../entities/cost-centre/index.js';
import { translateApiError, useBudgetsTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_TH_STICKY, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { Alert, Button, Combobox, EmptyState, FormActions, FormField, FormGrid, Input, Select, toast } from '../../../shared/ui/index.js';
import {
  budgetPayload,
  budgetToForm,
  emptyLine,
  fillYear,
  isNameTaken,
  isValidAmount,
  lineTotal,
  monthsOfYear,
  natureTotal,
  validateBudget,
} from '../model/budgetForm.js';
import type { BudgetFormError, BudgetFormLine, BudgetFormState } from '../model/budgetForm.js';

const WHOLE_COMPANY = 'all';

export interface BudgetFormProps {
  /** Null for a new budget. */
  budget: BudgetDetailView | null;
  /** The ledgers and years the server offers. */
  options: Pick<BudgetListResponse, 'ledgers' | 'years'>;
  defaultYearStart: string;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

/** M21: name, year, cost centre and one row of twelve monthly amounts per ledger. The server has the last word on every rule. */
export function BudgetForm({ budget, options, defaultYearStart, onSaved, onCancel }: BudgetFormProps) {
  const { t, i18n } = useBudgetsTranslation();
  const id = useId();
  const save = useSaveBudget();
  const centres = useCostCentreOptions();
  const [state, setState] = useState<BudgetFormState>(() =>
    budget ? budgetToForm(budget) : { name: '', yearStart: defaultYearStart, costCentreId: '', lines: [] },
  );
  const [errors, setErrors] = useState<BudgetFormError[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const patch = (next: Partial<BudgetFormState>) => setState((s) => ({ ...s, ...next }));
  const setLine = (index: number, line: BudgetFormLine) => patch({ lines: state.lines.map((l, i) => (i === index ? line : l)) });

  const months = monthsOfYear(state.yearStart);
  const used = new Set(state.lines.map((l) => l.ledger.id));
  // A budget can already use a cost centre or a year that is no longer offered; keep it selectable.
  const centreOptions = useMemo(() => {
    const own = budget?.costCentre;
    const all = own && !centres.some((c) => c.id === own.id) ? [own, ...centres] : centres;
    return [{ value: WHOLE_COMPANY, label: t('budgets:wholeCompany') }, ...all.map((c) => ({ value: c.id, label: c.name }))];
  }, [budget, centres, t]);
  const yearOptions = options.years.map((y) => ({ value: y.yearStart, label: y.label }));
  if (budget && !yearOptions.some((y) => y.value === budget.yearStart)) yearOptions.push({ value: budget.yearStart, label: budget.yearLabel });

  async function submit() {
    const found = validateBudget(state);
    setErrors(found);
    setBanner(null);
    if (found.length > 0) return;
    try {
      const saved = await save.mutateAsync({ target: budget, body: budgetPayload(state) });
      toast({ tone: 'success', title: t('budgets:form.saved', { name: saved.name }) });
      onSaved(saved.id);
    } catch (error) {
      if (isNameTaken(error)) setErrors(['nameTaken']);
      else setBanner(translateApiError(error));
    }
  }

  const nameError = errors.find((e) => e === 'nameRequired' || e === 'nameTaken');
  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {banner ? <Alert tone="danger" title={banner} /> : null}
      <FormGrid>
        <FormField label={t('budgets:form.name')} required {...withDefined('error', nameError ? t(`budgets:form.error.${nameError}`) : undefined)}>
          <Input value={state.name} maxLength={80} autoComplete="off" placeholder={t('budgets:form.namePlaceholder')} onChange={(e) => patch({ name: e.target.value })} />
        </FormField>
        <FormField label={t('budgets:form.year')} required>
          <Select options={yearOptions} value={state.yearStart} onValueChange={(yearStart) => patch({ yearStart })} />
        </FormField>
        {centreOptions.length > 1 ? (
          <FormField label={t('budgets:form.scope')} hint={t('budgets:form.scopeHint')}>
            <Select
              options={centreOptions}
              value={state.costCentreId || WHOLE_COMPANY}
              onValueChange={(v) => patch({ costCentreId: v === WHOLE_COMPANY ? '' : v })}
            />
          </FormField>
        ) : null}
      </FormGrid>

      <section aria-labelledby={`${id}-lines`} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id={`${id}-lines`} className="text-base font-semibold text-text">
              {t('budgets:form.lines')}
            </h2>
            <p className="text-sm text-text-muted">{t('budgets:form.linesHint')}</p>
          </div>
          <div className="w-full sm:w-80">
            <Combobox
              aria-label={t('budgets:form.addLedger')}
              placeholder={t('budgets:form.addLedger')}
              emptyText={t('budgets:form.noLedger')}
              options={options.ledgers
                .filter((l) => !used.has(l.id))
                .map((l) => ({ value: l.id, label: l.name, hint: t(`budgets:nature.${l.nature}`) }))}
              value={null}
              onValueChange={(value) => {
                const ledger = options.ledgers.find((l) => l.id === value);
                if (ledger) patch({ lines: [...state.lines, emptyLine(ledger)] });
              }}
            />
          </div>
        </div>
        {errors.includes('noLines') ? <Alert tone="danger" title={t('budgets:form.error.noLines')} /> : null}
        {errors.includes('amountInvalid') ? <Alert tone="danger" title={t('budgets:form.error.amountInvalid')} /> : null}
        {state.lines.length === 0 ? (
          <EmptyState variant="inline" title={t('budgets:form.emptyLines')} />
        ) : (
          <div className={REPORT_WRAP}>
            <table className={`${REPORT_TABLE} min-w-[84rem]`}>
              <caption className="sr-only">{t('budgets:form.lines')}</caption>
              <thead className={REPORT_THEAD}>
                <tr>
                  <th scope="col" className={`${REPORT_TH_STICKY} min-w-48 text-left`}>
                    {t('budgets:col.ledger')}
                  </th>
                  {months.map((m) => (
                    <th key={m} scope="col" className={`${REPORT_TH} text-right`}>
                      {monthLabel(m, i18n.language)}
                    </th>
                  ))}
                  <th scope="col" className={`${REPORT_TH} text-right`}>
                    {t('budgets:col.total')}
                  </th>
                  <th scope="col" className={REPORT_TH}>
                    <span className="sr-only">{t('budgets:col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.lines.map((line, row) => (
                  <tr key={line.ledger.id} className="border-t border-border">
                    <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-medium">
                      {line.ledger.name}
                      <span className="block text-xs font-normal text-text-subtle">{t(`budgets:nature.${line.ledger.nature}`)}</span>
                    </th>
                    {line.amounts.map((amount, col) => (
                      <td key={months[col]} className="px-1 py-1.5">
                        <Input
                          value={amount}
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={17}
                          className="h-8 min-w-20 px-2 py-1 text-right text-sm tabular-nums"
                          aria-label={t('budgets:form.amountOf', { ledger: line.ledger.name, month: monthLabel(months[col] ?? '', i18n.language) })}
                          aria-invalid={isValidAmount(amount) ? undefined : true}
                          onChange={(e) => setLine(row, { ...line, amounts: line.amounts.map((a, i) => (i === col ? e.target.value : a)) })}
                        />
                      </td>
                    ))}
                    <td className={REPORT_NUM}>{formatMoney(lineTotal(line))}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center gap-1">
                        <Button type="button" size="sm" variant="ghost" className="whitespace-nowrap" onClick={() => setLine(row, fillYear(line))}>
                          {t('budgets:form.fill')}
                          <span className="sr-only"> {line.ledger.name}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          aria-label={t('budgets:form.remove', { ledger: line.ledger.name })}
                          onClick={() => patch({ lines: state.lines.filter((_, i) => i !== row) })}
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {state.lines.length > 0 ? (
          <p className="text-sm tabular-nums text-text-muted" aria-live="polite">
            {t('budgets:form.totals', { income: formatMoney(natureTotal(state.lines, 'income')), expense: formatMoney(natureTotal(state.lines, 'expense')) })}
          </p>
        ) : null}
      </section>

      <FormActions
        start={
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onCancel}>
            {t('common:actions.cancel')}
          </Button>
        }
        end={
          <Button type="submit" loading={save.isPending}>
            {t('common:actions.save')}
          </Button>
        }
      />
    </form>
  );
}
