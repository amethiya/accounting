import { GST_RULE_DEFS, gstRuleDef, isValidGstRuleValue, normalizeGstRuleValue } from '@books/shared';
import type { GstRuleDef, GstRuleView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { addGstRule } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatRuleValue, monthName, todayIst } from '../../shared/lib/gst-rule-format.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  Textarea,
  toast,
} from '../../shared/ui/index.js';

/** The earliest GST effective date (GST launch, T-1916 D3). */
export const GST_MIN_EFFECTIVE_DATE = '2017-07-01';

export interface AddGstRuleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selected rule (from the row action), or null to choose in the dialog. */
  initialKey: string | null;
  /** Current value per rule key, to summarise old to new. */
  currentByKey: Record<string, GstRuleView>;
  /** Known keys the API returned, so a rule the registry does not define yet is not offered. */
  ruleKeys: string[];
  ruleName: (key: string) => string;
}

type Errors = Partial<Record<'key' | 'value' | 'date' | 'note', string>>;

const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

/**
 * Add an effective-dated GST rule value (T-1916 D3). Two steps: fill in, then confirm old to new.
 * Append-only: the dialog never edits or deletes a row. The server stays the authority on every check.
 */
export function AddGstRuleDialog({ open, onOpenChange, initialKey, currentByKey, ruleKeys, ruleName }: AddGstRuleDialogProps) {
  const { t, i18n } = useAppTranslation(['gstRules', 'common']);
  const lang = i18n.language;
  const queryClient = useQueryClient();

  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [key, setKey] = useState<string>('');
  const [value, setValue] = useState('');
  const [month, setMonth] = useState('01');
  const [day, setDay] = useState('01');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('form');
    setKey(initialKey ?? '');
    setValue('');
    setMonth('01');
    setDay('01');
    setDate('');
    setNote('');
    setErrors({});
    setServerError(null);
  }, [open, initialKey]);

  const def: GstRuleDef | undefined = key ? gstRuleDef(key) : undefined;
  const today = todayIst();
  const isPast = date !== '' && date < today;
  const offered = useMemo(() => ruleKeys.filter((k) => GST_RULE_DEFS.some((d) => d.key === k)), [ruleKeys]);

  const submittedValue = (): string => {
    if (!def) return '';
    return def.kind === 'monthDay' ? `${month}-${day}` : value.trim();
  };

  const mutation = useMutation({
    mutationFn: () => {
      if (!def) throw new Error('rule');
      return addGstRule({ key, effectiveFrom: date, value: normalizeGstRuleValue(def, submittedValue()), note: note.trim() });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['platform', 'gst-rules'], data);
      toast({ tone: 'success', title: t('gstRules:dialog.added') });
      onOpenChange(false);
    },
    onError: (error) => {
      setServerError(translateApiError(error));
      setStep('form');
    },
  });

  const validate = (): Errors => {
    const next: Errors = {};
    if (!def) {
      next.key = t('gstRules:dialog.errors.ruleRequired');
      return next;
    }
    const v = submittedValue();
    if (def.kind === 'money' && v.startsWith('-')) next.value = t('gstRules:dialog.errors.valueNegative');
    else if (!isValidGstRuleValue(def, v)) next.value = t('gstRules:dialog.errors.valueInvalid');
    if (date === '') next.date = t('gstRules:dialog.errors.dateRequired');
    else if (date < GST_MIN_EFFECTIVE_DATE) next.date = t('gstRules:dialog.errors.dateTooEarly');
    if (note.trim().length < 3 || note.trim().length > 300) next.note = t('gstRules:dialog.errors.noteLength');
    return next;
  };

  const onReview = () => {
    setServerError(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length === 0) setStep('confirm');
  };

  const current = key ? currentByKey[key] : undefined;
  const newDisplay = def && step === 'confirm' ? formatRuleValue(key, normalizeGstRuleValue(def, submittedValue()), lang) : '';

  const valueHint =
    def?.kind === 'money'
      ? t('gstRules:dialog.valueMoney')
      : def?.kind === 'integer'
        ? t('gstRules:dialog.valueInteger', { min: def.min ?? 0, max: def.max ?? 999 })
        : def?.kind === 'text'
          ? t('gstRules:dialog.valueText')
          : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => (mutation.isPending ? undefined : onOpenChange(o))}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto max-sm:inset-0 max-sm:m-0 max-sm:h-full max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{step === 'confirm' ? t('gstRules:dialog.confirmTitle') : t('gstRules:dialog.title')}</DialogTitle>
          <DialogDescription>{t('gstRules:dialog.description')}</DialogDescription>
        </DialogHeader>

        {serverError ? <Alert tone="danger" title={serverError} /> : null}

        {step === 'form' ? (
          <div className="flex flex-col gap-4">
            <FormField label={t('gstRules:dialog.rule')} required {...(errors.key ? { error: errors.key } : {})}>
              <Select
                value={key}
                onValueChange={(k) => {
                  setKey(k);
                  setValue('');
                }}
                placeholder={t('gstRules:dialog.rulePlaceholder')}
                options={offered.map((k) => ({ value: k, label: ruleName(k) }))}
              />
            </FormField>

            {def?.kind === 'monthDay' ? (
              <div className="grid grid-cols-2 gap-3">
                <FormField label={t('gstRules:dialog.month')} required>
                  <Select value={month} onValueChange={setMonth} options={MONTHS.map((m) => ({ value: m, label: monthName(Number(m), lang) }))} />
                </FormField>
                <FormField label={t('gstRules:dialog.day')} required {...(errors.value ? { error: errors.value } : {})}>
                  <Select value={day} onValueChange={setDay} options={DAYS.map((d) => ({ value: d, label: String(Number(d)) }))} />
                </FormField>
              </div>
            ) : def ? (
              <FormField
                label={t('gstRules:dialog.value')}
                required
                {...(valueHint ? { hint: valueHint } : {})}
                {...(errors.value ? { error: errors.value } : {})}
              >
                <Input
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  inputMode={def.kind === 'text' ? 'text' : 'decimal'}
                  autoComplete="off"
                />
              </FormField>
            ) : null}

            <FormField
              label={t('gstRules:dialog.effectiveFrom')}
              required
              hint={t('gstRules:dialog.effectiveHint')}
              {...(errors.date ? { error: errors.date } : {})}
            >
              <Input type="date" min={GST_MIN_EFFECTIVE_DATE} value={date} onChange={(e) => setDate(e.target.value)} />
            </FormField>

            {isPast ? <Alert tone="warning" title={t('gstRules:dialog.pastWarningTitle')} description={t('gstRules:dialog.pastWarning')} /> : null}

            <FormField
              label={t('gstRules:dialog.note')}
              required
              hint={t('gstRules:dialog.noteHint')}
              {...(errors.note ? { error: errors.note } : {})}
            >
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('gstRules:dialog.notePlaceholder')}
                rows={3}
                maxLength={300}
              />
            </FormField>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-text">{ruleName(key)}</p>
            <dl className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted p-4 text-sm sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <dt className="text-text-muted">{t('gstRules:dialog.from')}</dt>
                <dd className="font-medium tabular-nums text-text">
                  {current ? formatRuleValue(key, current.value, lang) : t('gstRules:dialog.noCurrent')}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-text-muted">{t('gstRules:dialog.to')}</dt>
                <dd className="font-semibold tabular-nums text-primary">{newDisplay}</dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-text-muted">{t('gstRules:dialog.takesEffect')}</dt>
                <dd className="font-medium tabular-nums text-text">{formatDate(date)}</dd>
              </div>
            </dl>
            <p className="text-sm text-text-muted">{note.trim()}</p>
            {isPast ? <Alert tone="warning" title={t('gstRules:dialog.pastWarningTitle')} description={t('gstRules:dialog.pastWarning')} /> : null}
          </div>
        )}

        <DialogFooter className="max-sm:mt-auto">
          {step === 'form' ? (
            <>
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {t('gstRules:dialog.cancel')}
              </Button>
              <Button onClick={onReview}>{t('gstRules:dialog.review')}</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setStep('form')} disabled={mutation.isPending}>
                {t('gstRules:dialog.back')}
              </Button>
              <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
                {mutation.isPending ? t('gstRules:dialog.saving') : t('gstRules:dialog.confirm')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
