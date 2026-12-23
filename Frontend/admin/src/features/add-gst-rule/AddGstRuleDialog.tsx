import { GST_RULE_DEFS, gstRuleDef, isValidGstRuleValue, normalizeGstRuleValue } from '@books/shared';
import type { GstRuleView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { addGstRule } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatRuleValue, monthName, todayIst } from '../../shared/lib/gst-rule-format.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Form, toast } from '../../shared/ui/index.js';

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

const twoDigits = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1).padStart(2, '0'));

interface Values {
  key: string;
  value: string;
  month: string;
  day: string;
  effectiveFrom: string;
  note: string;
}

/** The value as the server stores it: a rule about a day of the year is "month-day". */
const typedValue = ({ key, value, month, day }: Values) => (gstRuleDef(key)?.kind === 'monthDay' ? `${month}-${day}` : value.trim());

/**
 * Add an effective-dated GST rule value (T-1916 D3). Two steps: fill in, then confirm old to new.
 * Append-only: the dialog never edits or deletes a row. The server stays the authority on every check.
 */
export function AddGstRuleDialog({ open, onOpenChange, ...rest }: AddGstRuleDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto">
        <Steps {...rest} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Steps({ initialKey, currentByKey, ruleKeys, ruleName, onClose }: Omit<AddGstRuleDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const { t, i18n } = useAppTranslation(['gstRules', 'common']);
  const lang = i18n.language;
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState<Values>({ key: initialKey ?? '', value: '', month: '01', day: '01', effectiveFrom: '', note: '' });
  const [confirming, setConfirming] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const def = gstRuleDef(typed.key);
      if (!def) throw new Error('rule');
      return addGstRule({ key: typed.key, effectiveFrom: typed.effectiveFrom, value: normalizeGstRuleValue(def, typedValue(typed)), note: typed.note.trim() });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['platform', 'gst-rules'], data);
      toast({ tone: 'success', title: t('gstRules:dialog.added') });
      onClose();
    },
    onError: () => setConfirming(false),
  });

  const pastWarning = (date: string) =>
    date !== '' && date < todayIst() ? <Alert tone="warning" title={t('gstRules:dialog.pastWarningTitle')} description={t('gstRules:dialog.pastWarning')} /> : null;

  const valueHint = ({ key }: Values) => {
    const def = gstRuleDef(key);
    if (def?.kind === 'money') return t('gstRules:dialog.valueMoney');
    if (def?.kind === 'integer') return t('gstRules:dialog.valueInteger', { min: def.min ?? 0, max: def.max ?? 999 });
    return t('gstRules:dialog.valueText');
  };
  const checkValue = (_: unknown, now: Values) => {
    const def = gstRuleDef(now.key);
    if (!def) return undefined;
    const value = typedValue(now);
    if (def.kind === 'money' && value.startsWith('-')) return t('gstRules:dialog.errors.valueNegative');
    return isValidGstRuleValue(def, value) ? undefined : t('gstRules:dialog.errors.valueInvalid');
  };
  const isDay = ({ key }: Values) => gstRuleDef(key)?.kind === 'monthDay';
  const noteLength = t('gstRules:dialog.errors.noteLength');

  if (!confirming) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t('gstRules:dialog.title')}</DialogTitle>
          <DialogDescription>{t('gstRules:dialog.description')}</DialogDescription>
        </DialogHeader>
        <Form
          onCancel={onClose}
          submitLabel={t('gstRules:dialog.review')}
          notice={save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          // Coming back from the second step shows what was typed.
          initialValues={typed}
          derive={(patch) => (patch.key !== undefined ? { ...patch, value: '' } : patch)}
          onSubmit={(_, { values }) => {
            save.reset();
            setTyped(values);
            setConfirming(true);
          }}
          fields={[
            {
              name: 'key',
              type: 'select',
              wide: true,
              label: t('gstRules:dialog.rule'),
              placeholder: t('gstRules:dialog.rulePlaceholder'),
              required: t('gstRules:dialog.errors.ruleRequired'),
              options: ruleKeys.filter((k) => GST_RULE_DEFS.some((d) => d.key === k)).map((k) => ({ value: k, label: ruleName(k) })),
            },
            { name: 'month', type: 'select', label: t('gstRules:dialog.month'), required: true, show: isDay, options: twoDigits(12).map((m) => ({ value: m, label: monthName(Number(m), lang) })) },
            {
              name: 'day',
              type: 'select',
              label: t('gstRules:dialog.day'),
              required: true,
              show: isDay,
              options: twoDigits(31).map((d) => ({ value: d, label: String(Number(d)) })),
              validation: { custom: checkValue },
            },
            {
              name: 'value',
              type: 'text',
              wide: true,
              autoComplete: 'off',
              label: t('gstRules:dialog.value'),
              hint: valueHint,
              required: t('gstRules:dialog.errors.valueInvalid'),
              show: (v) => gstRuleDef(v.key) !== undefined && !isDay(v),
              validation: { custom: checkValue },
            },
            {
              name: 'effectiveFrom',
              type: 'date',
              wide: true,
              label: t('gstRules:dialog.effectiveFrom'),
              hint: t('gstRules:dialog.effectiveHint'),
              required: t('gstRules:dialog.errors.dateRequired'),
              validation: { min: GST_MIN_EFFECTIVE_DATE, message: t('gstRules:dialog.errors.dateTooEarly') },
            },
            {
              name: 'note',
              type: 'textarea',
              label: t('gstRules:dialog.note'),
              hint: t('gstRules:dialog.noteHint'),
              placeholder: t('gstRules:dialog.notePlaceholder'),
              required: noteLength,
              validation: { minLength: 3, maxLength: 300, message: noteLength },
            },
          ]}
        >
          {({ values }) => pastWarning(values.effectiveFrom)}
        </Form>
      </>
    );
  }

  const def = gstRuleDef(typed.key);
  const current = currentByKey[typed.key];
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('gstRules:dialog.confirmTitle')}</DialogTitle>
        <DialogDescription>{t('gstRules:dialog.description')}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium text-text">{ruleName(typed.key)}</p>
        <dl className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted p-4 text-sm sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <dt className="text-text-muted">{t('gstRules:dialog.from')}</dt>
            <dd className="font-medium tabular-nums text-text">{current ? formatRuleValue(typed.key, current.value, lang) : t('gstRules:dialog.noCurrent')}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-text-muted">{t('gstRules:dialog.to')}</dt>
            <dd className="font-semibold tabular-nums text-primary">{def ? formatRuleValue(typed.key, normalizeGstRuleValue(def, typedValue(typed)), lang) : ''}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-text-muted">{t('gstRules:dialog.takesEffect')}</dt>
            <dd className="font-medium tabular-nums text-text">{formatDate(typed.effectiveFrom)}</dd>
          </div>
        </dl>
        <p className="text-sm text-text-muted">{typed.note.trim()}</p>
        {pastWarning(typed.effectiveFrom)}
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={() => setConfirming(false)} disabled={save.isPending}>
          {t('gstRules:dialog.back')}
        </Button>
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {save.isPending ? t('gstRules:dialog.saving') : t('gstRules:dialog.confirm')}
        </Button>
      </DialogFooter>
    </>
  );
}
