import { ENTRY_RULE_TYPES, ENTRY_RULE_TYPE_KEYS, NARRATION_TEMPLATE_MAX } from '@books/shared';
import type { EntryRuleKey, EntryRuleType, EntryRules, SettingsView } from '@books/shared';
import { useState } from 'react';

import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { putEntryRules } from '../../../shared/api/settings.js';
import { enumLabel, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { FormField, Select } from '../../../shared/ui/index.js';
import type { FormFieldConfig } from '../../../shared/ui/index.js';

type Values = Omit<EntryRules, 'narrationText'> & { narrationText: string };

const GROUPS: ReadonlyArray<{ key: 'narration' | 'checks' | 'speed'; rules: readonly EntryRuleKey[] }> = [
  { key: 'narration', rules: ['narrationRequired', 'narrationText', 'referenceRequired'] },
  { key: 'checks', rules: ['negativeStock', 'creditLimit', 'overdue', 'priceChange'] },
  { key: 'speed', rules: ['lastRate', 'narrationEnter', 'printAfterSave'] },
];
const LEVELED: ReadonlySet<EntryRuleKey> = new Set(['negativeStock', 'creditLimit', 'overdue', 'priceChange']);
const LEVELS = ['allow', 'warn', 'stop'] as const;

export interface EditEntryRulesFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-6502: pick a kind of entry, then say what it must have, what it warns about and what it stops. */
export function EditEntryRulesForm({ settings, canEdit }: EditEntryRulesFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putEntryRules);
  const [type, setType] = useState<EntryRuleType>('sales_invoice');
  const allowed: readonly EntryRuleKey[] = ENTRY_RULE_TYPES[type];
  const rules = settings.entryRules[type];

  const fieldOf = (rule: EntryRuleKey): FormFieldConfig<Values> => {
    const base = { name: rule, label: t(`settings:entryRules.rule.${rule}.label`), hint: t(`settings:entryRules.rule.${rule}.hint`) };
    if (rule === 'narrationText') return { ...base, type: 'text', validation: { maxLength: NARRATION_TEMPLATE_MAX } };
    if (LEVELED.has(rule)) return { ...base, type: 'segmented', options: LEVELS.map((l) => ({ value: l, label: t(`settings:entryRules.level.${l}`) })) };
    return { ...base, type: 'checkbox' };
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-xs">
        <FormField label={t('settings:entryRules.type')} id="entry-rule-type">
          <Select options={ENTRY_RULE_TYPE_KEYS.map((k) => ({ value: k, label: enumLabel(t, 'reviewDocumentType', k) }))} value={type} onValueChange={(v) => setType(v as EntryRuleType)} />
        </FormField>
      </div>
      <SettingsForm
        key={`${type}-${settings.version}`}
        canEdit={canEdit}
        initialValues={{ ...rules, narrationText: rules.narrationText ?? '' } as Values}
        toBody={(values) => ({
          expectedVersion: settings.version,
          rules: { [type]: Object.fromEntries(allowed.map((rule) => [rule, rule === 'narrationText' ? values.narrationText.trim() || null : values[rule]])) },
        })}
        onSubmit={section.save}
        notice={section.notice}
        sections={GROUPS.map((g) => ({
          title: t(`settings:entryRules.group.${g.key}`),
          columns: 1 as const,
          fields: g.rules.filter((rule) => allowed.includes(rule)).map(fieldOf),
        })).filter((g) => g.fields.length > 0)}
      />
    </div>
  );
}
