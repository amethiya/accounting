import { APPROVAL_MAX_LEVELS, APPROVAL_RULE_NAME_MAX, REVIEW_DOCUMENT_TYPES } from '@books/shared';
import type { ApprovalRoleOption, ApprovalRuleBody, ApprovalRuleView } from '@books/shared';
import { Plus, X } from 'lucide-react';

import { enumLabel, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { compareMoney } from '../../../shared/lib/money.js';
import { Button, Form, Select, toast } from '../../../shared/ui/index.js';
import { useSaveApprovalRule } from '../model/useApprovalRules.js';

const TYPES = REVIEW_DOCUMENT_TYPES.filter((type) => type.available && type.reviewable);
type Route = ApprovalRuleView['route'];

export interface ApprovalRuleFormProps {
  /** Null to add a rule. */
  rule: ApprovalRuleView | null;
  roleOptions: readonly ApprovalRoleOption[];
  hasFirm: boolean;
  onDone: () => void;
}

interface Values {
  name: string;
  route: Route;
  /** Blank: every type of document. */
  documentType: string;
  minAmount: string;
  /** Blank: no upper limit. */
  maxAmount: string;
  /** The approving role of each level, in order; blank until one is chosen. */
  roleIds: string[];
  isActive: boolean;
}

/** M20: add or edit one approval rule: who approves, which documents, which amounts, and the roles in order. */
export function ApprovalRuleForm({ rule, roleOptions, hasFirm, onDone }: ApprovalRuleFormProps) {
  const { t } = useSettingsTranslation();
  const save = useSaveApprovalRule();

  function rolesFor({ route, documentType }: Values) {
    const module = TYPES.find((type) => type.key === documentType)?.module;
    return roleOptions.filter((role) => role.route === route && (module === undefined || role.approveModules.includes(module)));
  }
  /** A role that no longer fits the chosen route or type counts as not chosen, so the person picks again. */
  function chosenRoles(values: Values): string[] {
    const roles = rolesFor(values);
    return values.roleIds.map((id) => (roles.some((role) => role.id === id) ? id : ''));
  }

  return (
    <Form
      columns={2}
      initialValues={
        {
          name: rule?.name ?? '',
          route: rule?.route ?? (hasFirm ? 'practice' : 'company'),
          documentType: rule?.documentType ?? '',
          minAmount: rule?.minAmount ?? '0.00',
          maxAmount: rule?.maxAmount ?? '',
          roleIds: rule?.steps.map((step) => step.role.id) ?? [''],
          isActive: rule?.isActive ?? true,
        } as Values
      }
      toBody={(values) => ({ ...values, name: values.name.trim(), documentType: values.documentType || null, maxAmount: values.maxAmount || null, roleIds: chosenRoles(values) })}
      onSubmit={async (body: ApprovalRuleBody) => {
        await save.mutateAsync({ target: rule ? { id: rule.id, version: rule.version } : null, body });
        toast({ tone: 'success', title: rule ? t('settings:approvals.toast.updated') : t('settings:approvals.toast.created') });
        onDone();
      }}
      onCancel={onDone}
      fields={[
        {
          name: 'name',
          type: 'text',
          label: t('settings:approvals.field.name'),
          required: t('settings:approvals.error.name'),
          wide: true,
          placeholder: t('settings:approvals.field.namePlaceholder'),
          validation: { maxLength: APPROVAL_RULE_NAME_MAX },
        },
        {
          name: 'route',
          type: 'radioCards',
          label: t('settings:approvals.field.route'),
          wide: true,
          columns: 1,
          options: (['company', 'practice'] as const).map((value) => ({
            value,
            label: t(`settings:approvals.route.${value}`),
            disabled: value === 'practice' && !hasFirm && rule?.route !== 'practice',
          })),
        },
        {
          name: 'documentType',
          type: 'select',
          label: t('settings:approvals.field.documentType'),
          wide: true,
          options: [{ value: '', label: t('settings:approvals.allTypes') }, ...TYPES.map((type) => ({ value: type.key, label: enumLabel(t, 'reviewDocumentType', type.key) }))],
        },
        { name: 'minAmount', type: 'money', label: t('settings:approvals.field.min'), required: true },
        {
          name: 'maxAmount',
          type: 'money',
          label: t('settings:approvals.field.max'),
          hint: t('settings:approvals.field.maxHint'),
          validation: {
            custom: (value, { minAmount }) => (value && minAmount && compareMoney(value as string, minAmount) <= 0 ? t('settings:approvals.error.band') : undefined),
          },
        },
        {
          name: 'roleIds',
          type: 'custom',
          label: t('settings:approvals.field.levels'),
          hint: t('settings:approvals.field.levelsHint'),
          required: true,
          wide: true,
          validation: { custom: (_, values) => (chosenRoles(values).includes('') ? t('settings:approvals.error.levels') : undefined) },
          render: ({ values, onChange }) => <ApprovalLevels chosen={chosenRoles(values)} roles={rolesFor(values)} onChange={onChange} />,
        },
        { name: 'isActive', type: 'checkbox', label: t('settings:approvals.field.active'), wide: true },
      ]}
    >
      {() => (rule ? <p className="text-xs text-text-muted">{t('settings:approvals.inFlight')}</p> : null)}
    </Form>
  );
}

interface ApprovalLevelsProps {
  chosen: string[];
  roles: readonly ApprovalRoleOption[];
  onChange: (roleIds: string[]) => void;
  'aria-describedby'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
}

/** One role for each level, in the order they approve. */
function ApprovalLevels({ chosen, roles, onChange, 'aria-describedby': describedBy, 'aria-invalid': invalid }: ApprovalLevelsProps) {
  const { t } = useSettingsTranslation();
  return (
    <div role="group" aria-label={t('settings:approvals.field.levels')} aria-describedby={describedBy} className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {chosen.map((roleId, index) => (
          <li key={index} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-text-muted">{t('settings:approvals.level', { level: index + 1 })}</span>
            <Select
              className="flex-1"
              aria-label={t('settings:approvals.level', { level: index + 1 })}
              aria-invalid={invalid === true && roleId === ''}
              placeholder={t('settings:approvals.field.role')}
              value={roleId}
              onValueChange={(id) => onChange(chosen.map((current, i) => (i === index ? id : current)))}
              options={roles.map((role) => ({ value: role.id, label: role.name }))}
            />
            {chosen.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t('settings:approvals.removeLevel', { level: index + 1 })}
                onClick={() => onChange(chosen.filter((_, i) => i !== index))}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {chosen.length < APPROVAL_MAX_LEVELS ? (
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => onChange([...chosen, ''])}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('settings:approvals.addLevel')}
        </Button>
      ) : null}
    </div>
  );
}
