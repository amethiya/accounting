import { REVIEW_DOCUMENT_TYPES, reviewPolicy } from '@books/shared';
import type { EffectiveReviewPolicy, PutReviewPolicyBody, ReviewPolicy, SettingsView } from '@books/shared';
import { useState } from 'react';

import { SettingsForm, useSectionSave } from '../../../entities/company-settings/index.js';
import { putReviewPolicy } from '../../../shared/api/settings.js';
import { enumLabel, useSettingsTranslation } from '../../../shared/i18n/index.js';
import type { SettingsT } from '../../../shared/i18n/index.js';
import { ConfirmDialog, Select } from '../../../shared/ui/index.js';

const INHERIT = 'inherit';
type OverrideChoice = typeof INHERIT | EffectiveReviewPolicy;

/** Reviewable types that exist today, plus statement posting (`statement_batch`, the posting gate, Q-REV-14 A). */
const ROWS = REVIEW_DOCUMENT_TYPES.filter((type) => type.available && (type.reviewable || type.key === 'statement_batch'));

interface Values {
  policy: ReviewPolicy;
  overrides: Record<string, OverrideChoice>;
}

function toValues(settings: SettingsView): Values {
  const overrides: Record<string, OverrideChoice> = {};
  for (const row of ROWS) overrides[row.key] = INHERIT;
  for (const o of settings.review.overrides) overrides[o.documentType] = o.policy;
  return { policy: settings.review.policy, overrides };
}

function policyLabel(t: SettingsT, value: OverrideChoice | ReviewPolicy): string {
  return value === INHERIT ? t('settings:review.inherit') : enumLabel(t, 'reviewPolicy', value);
}

/**
 * What a row currently resolves to. The server returns this for every reviewable type; for the
 * statement posting gate (not in that list) the same rule is shown from the saved settings, as
 * information only: override, then the company policy, then (auto) the managing firm.
 */
function effectiveFor(settings: SettingsView, key: string): { policy: EffectiveReviewPolicy; source: 'override' | 'company' | 'auto' } {
  const fromServer = settings.review.effective.find((e) => e.documentType === key);
  if (fromServer) return { policy: fromServer.policy, source: fromServer.source };
  const override = settings.review.overrides.find((o) => o.documentType === key);
  if (override) return { policy: override.policy, source: 'override' };
  if (settings.review.policy !== 'auto') return { policy: settings.review.policy, source: 'company' };
  return { policy: settings.review.managingFirm ? 'practice' : 'none', source: 'auto' };
}

/** What the change is, one line for each setting that differs. Listed before it is saved. */
function describeChanges(t: SettingsT, from: Values, to: Values): string[] {
  const company =
    from.policy === to.policy ? [] : [t('settings:review.change.company', { from: policyLabel(t, from.policy), to: policyLabel(t, to.policy) })];
  const types = ROWS.filter((row) => from.overrides[row.key] !== to.overrides[row.key]).map((row) =>
    t('settings:review.change.type', {
      type: enumLabel(t, 'reviewDocumentType', row.key),
      from: policyLabel(t, from.overrides[row.key] ?? INHERIT),
      to: policyLabel(t, to.overrides[row.key] ?? INHERIT),
    }),
  );
  return [...company, ...types];
}

export interface EditReviewPolicyFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D3: is review required before entries post, and by whom. A change is confirmed, with what changes listed. */
export function EditReviewPolicyForm({ settings, canEdit }: EditReviewPolicyFormProps) {
  const { t } = useSettingsTranslation();
  const section = useSectionSave(putReviewPolicy);
  /** The changes the person is asked to confirm, and how to give the form their answer. */
  const [asking, setAsking] = useState<{ changes: string[]; answer: (yes: boolean) => void } | null>(null);
  const firm = settings.review.managingFirm;
  const saved = toValues(settings);

  async function confirmAndSave(body: PutReviewPolicyBody, { values }: { values: Values }) {
    const yes = await new Promise<boolean>((answer) => setAsking({ changes: describeChanges(t, saved, values), answer }));
    if (yes) await section.save(body);
  }

  function explain(value: ReviewPolicy): string {
    if (value === 'auto') return firm ? t('settings:review.option.auto.engaged', { firm: firm.name }) : t('settings:review.option.auto.selfManaged');
    if (value === 'practice') return firm ? t('settings:review.option.practice.firm', { firm: firm.name }) : t('settings:review.option.practice.noFirm');
    return t(`settings:review.option.${value}`);
  }

  const overrideOptions = (current: OverrideChoice) => [
    { value: INHERIT, label: t('settings:review.inherit') },
    ...(['practice', 'internal', 'none'] as const)
      .filter((value) => value !== 'practice' || firm !== null || current === 'practice')
      .map((value) => ({ value, label: enumLabel(t, 'reviewPolicy', value) })),
  ];

  return (
    <>
      <SettingsForm
        key={settings.version}
        canEdit={canEdit}
        initialValues={saved}
        toBody={(values) => ({
          expectedVersion: settings.version,
          policy: values.policy,
          overrides: ROWS.flatMap((row) => {
            const choice = values.overrides[row.key] ?? INHERIT;
            return choice === INHERIT ? [] : [{ documentType: row.key, policy: choice }];
          }),
        })}
        onSubmit={confirmAndSave}
        notice={section.notice}
        sections={[
          {
            title: t('settings:review.company.heading'),
            fields: [
              {
                name: 'policy',
                type: 'radioCards',
                label: t('settings:review.company.label'),
                wide: true,
                columns: 2,
                hint: (values) => (values.policy === 'internal' ? t('settings:review.internalNote') : undefined),
                options: reviewPolicy.options.map((value) => ({
                  value,
                  label: enumLabel(t, 'reviewPolicy', value),
                  description: explain(value),
                  // "By our accountant" needs an engaged accountant; a policy already saved stays selectable so it can be changed away from.
                  disabled: value === 'practice' && !firm && saved.policy !== 'practice',
                })),
              },
            ],
          },
          {
            title: t('settings:review.types.heading'),
            description: t('settings:review.types.description'),
            fields: [],
            content: ({ values, set }) => (
              <div className="flex flex-col gap-2">
                <div className="hidden grid-cols-[minmax(0,1fr)_12rem_13rem] gap-3 px-4 text-xs text-text-subtle md:grid" aria-hidden="true">
                  <span>{t('settings:review.types.documentType')}</span>
                  <span>{t('settings:review.types.policy')}</span>
                  <span>{t('settings:review.types.effective')}</span>
                </div>
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
                  {ROWS.map((row) => {
                    const effective = effectiveFor(settings, row.key);
                    const choice = values.overrides[row.key] ?? INHERIT;
                    const label = enumLabel(t, 'reviewDocumentType', row.key);
                    return (
                      <li key={row.key} className="grid grid-cols-1 gap-3 p-4 md:grid-cols-[minmax(0,1fr)_12rem_13rem] md:items-center">
                        <span className="text-sm font-medium text-text">{label}</span>
                        <Select
                          options={overrideOptions(choice)}
                          value={choice}
                          aria-label={t('settings:review.types.policyFor', { type: label })}
                          onValueChange={(v) => set({ overrides: { ...values.overrides, [row.key]: v as OverrideChoice } })}
                        />
                        <span className="flex flex-col text-sm">
                          <span className="text-xs text-text-subtle md:hidden">{t('settings:review.types.effective')}</span>
                          <span className="text-text">
                            {t('settings:review.effectiveValue', {
                              policy: enumLabel(t, 'reviewPolicy', effective.policy),
                              source: t(`settings:review.source.${effective.source}`),
                            })}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (open) return;
          asking?.answer(false);
          setAsking(null);
        }}
        title={t('settings:review.confirm.title')}
        description={
          <span className="flex flex-col gap-2">
            <span>{t('settings:review.confirm.description')}</span>
            {asking?.changes.map((line) => (
              <span key={line} className="font-medium text-text">
                {line}
              </span>
            ))}
          </span>
        }
        confirmLabel={t('settings:review.confirm.action')}
        onConfirm={() => asking?.answer(true)}
      />
    </>
  );
}
