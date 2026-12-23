import { APPROVAL_MAX_LEVELS, APPROVAL_RULE_NAME_MAX, REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { ApprovalRoleOption, ApprovalRuleView } from '@books/shared';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { enumLabel, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { compareMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, Checkbox, FormField, Input, MoneyField, RadioCards, Select, toast } from '../../../shared/ui/index.js';
import { useSaveApprovalRule } from '../model/useApprovalRules.js';

const ALL_TYPES = 'all';
const TYPES = REVIEW_DOCUMENT_TYPES.filter((type) => type.available && type.reviewable);
type Route = ApprovalRuleView['route'];

export interface ApprovalRuleFormProps {
  /** Null to add a rule. */
  rule: ApprovalRuleView | null;
  roleOptions: readonly ApprovalRoleOption[];
  hasFirm: boolean;
  onDone: () => void;
}

/** M20: add or edit one approval rule: who approves, which documents, which amounts, and the roles in order. */
export function ApprovalRuleForm({ rule, roleOptions, hasFirm, onDone }: ApprovalRuleFormProps) {
  const { t } = useSettingsTranslation();
  const save = useSaveApprovalRule();
  const [name, setName] = useState(rule?.name ?? '');
  const [route, setRoute] = useState<Route>(rule?.route ?? (hasFirm ? 'practice' : 'company'));
  const [documentType, setDocumentType] = useState(rule?.documentType ?? ALL_TYPES);
  const [min, setMin] = useState(rule?.minAmount ?? '0.00');
  const [max, setMax] = useState(rule?.maxAmount ?? '');
  const [levels, setLevels] = useState<string[]>(rule?.steps.map((step) => step.role.id) ?? ['']);
  const [isActive, setIsActive] = useState(rule?.isActive ?? true);
  const [tried, setTried] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const typeModule = TYPES.find((type) => type.key === documentType)?.module;
  const roles = roleOptions.filter(
    (role) => role.route === route && (typeModule === undefined || role.approveModules.includes(typeModule)),
  );
  // A role that no longer fits the chosen route or type shows as not chosen, so the user picks again.
  const chosen = levels.map((id) => (roles.some((role) => role.id === id) ? id : ''));

  const minValue = normalizeDecimalInput(min, 2);
  const maxValue = max.trim() === '' ? null : normalizeDecimalInput(max, 2);
  const errors = {
    name: name.trim() === '' ? t('settings:approvals.error.name') : undefined,
    min: minValue === null ? t('settings:approvals.error.amount') : undefined,
    max:
      max.trim() === ''
        ? undefined
        : maxValue === null
          ? t('settings:approvals.error.amount')
          : minValue !== null && compareMoney(maxValue, minValue) <= 0
            ? t('settings:approvals.error.band')
            : undefined,
    levels: chosen.includes('') ? t('settings:approvals.error.levels') : undefined,
  };
  const shown = tried ? errors : { name: undefined, min: undefined, max: undefined, levels: undefined };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setBanner(null);
    if (Object.values(errors).some((e) => e !== undefined) || minValue === null) return;
    try {
      await save.mutateAsync({
        target: rule ? { id: rule.id, version: rule.version } : null,
        body: {
          name: name.trim(),
          route,
          documentType: documentType === ALL_TYPES ? null : documentType,
          minAmount: minValue,
          maxAmount: maxValue,
          isActive,
          roleIds: chosen,
        },
      });
      toast({ tone: 'success', title: rule ? t('settings:approvals.toast.updated') : t('settings:approvals.toast.created') });
      onDone();
    } catch (error) {
      setBanner(translateApiError(error));
    }
  }

  return (
    <form className="flex flex-col gap-6" noValidate onSubmit={(e) => void submit(e)}>
      <fieldset disabled={save.isPending} className="flex flex-col gap-4">
        {banner ? <Alert tone="danger" title={banner} /> : null}
        <FormField label={t('settings:approvals.field.name')} required {...withDefined('error', shown.name)}>
          <Input
            value={name}
            maxLength={APPROVAL_RULE_NAME_MAX}
            placeholder={t('settings:approvals.field.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text">{t('settings:approvals.field.route')}</p>
          <RadioCards
            aria-label={t('settings:approvals.field.route')}
            columns={1}
            value={route}
            onValueChange={(v) => setRoute(v as Route)}
            options={(['company', 'practice'] as const).map((value) => ({
              value,
              label: t(`settings:approvals.route.${value}`),
              disabled: value === 'practice' && !hasFirm && rule?.route !== 'practice',
            }))}
          />
        </div>
        <FormField label={t('settings:approvals.field.documentType')}>
          <Select
            value={documentType}
            onValueChange={setDocumentType}
            options={[
              { value: ALL_TYPES, label: t('settings:approvals.allTypes') },
              ...TYPES.map((type) => ({ value: type.key as string, label: enumLabel(t, 'reviewDocumentType', type.key) })),
            ]}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('settings:approvals.field.min')} required {...withDefined('error', shown.min)}>
            <MoneyField value={min} onChange={setMin} />
          </FormField>
          <FormField label={t('settings:approvals.field.max')} hint={t('settings:approvals.field.maxHint')} {...withDefined('error', shown.max)}>
            <MoneyField value={max} onChange={setMax} />
          </FormField>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text">{t('settings:approvals.field.levels')}</p>
          <p className="text-xs text-text-muted">{t('settings:approvals.field.levelsHint')}</p>
          <ol className="flex flex-col gap-2">
            {chosen.map((roleId, index) => (
              <li key={index} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sm text-text-muted">{t('settings:approvals.level', { level: index + 1 })}</span>
                <Select
                  className="flex-1"
                  aria-label={t('settings:approvals.level', { level: index + 1 })}
                  aria-invalid={tried && roleId === ''}
                  placeholder={t('settings:approvals.field.role')}
                  value={roleId}
                  onValueChange={(id) => setLevels(chosen.map((current, i) => (i === index ? id : current)))}
                  options={roles.map((role) => ({ value: role.id, label: role.name }))}
                />
                {chosen.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t('settings:approvals.removeLevel', { level: index + 1 })}
                    onClick={() => setLevels(chosen.filter((_, i) => i !== index))}
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
          {shown.levels ? (
            <p role="alert" className="text-sm text-danger">
              {shown.levels}
            </p>
          ) : null}
          {chosen.length < APPROVAL_MAX_LEVELS ? (
            <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setLevels([...chosen, ''])}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('settings:approvals.addLevel')}
            </Button>
          ) : null}
        </div>
        <Checkbox checked={isActive} onChange={(e) => setIsActive(e.target.checked)} label={t('settings:approvals.field.active')} />
        {rule ? <p className="text-xs text-text-muted">{t('settings:approvals.inFlight')}</p> : null}
      </fieldset>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone} disabled={save.isPending}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t('common:actions.save')}
        </Button>
      </div>
    </form>
  );
}
