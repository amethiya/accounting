import { REVIEW_DOCUMENT_TYPES, reviewPolicy } from '@books/shared';
import type { EffectiveReviewPolicy, ReviewPolicy, SettingsView } from '@books/shared';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';

import {
  SectionFooter,
  SettingsFormCard,
  SettingsConflictNotice,
  bannerError,
  useSectionSave,
} from '../../../entities/company-settings/index.js';
import { putReviewPolicy } from '../../../shared/api/settings.js';
import { enumLabel, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import type { SettingsT } from '../../../shared/i18n/index.js';
import { Alert, ConfirmDialog, FormSection, RadioCards, Select } from '../../../shared/ui/index.js';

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

const FIELD_NAMES = ['policy', 'overrides'] as const;

export interface EditReviewPolicyFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D3: is review required before entries post, and by whom. A change is confirmed, with what changes listed. */
export function EditReviewPolicyForm({ settings, canEdit }: EditReviewPolicyFormProps) {
  const { t } = useSettingsTranslation();
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const [confirming, setConfirming] = useState(false);
  const saver = useSectionSave(putReviewPolicy, t('settings:toast.saved'));
  const firm = settings.review.managingFirm;

  useEffect(() => {
    setValues(toValues(settings));
  }, [settings]);

  const saved = useMemo(() => toValues(settings), [settings]);

  const changes = useMemo(() => {
    const lines: string[] = [];
    if (values.policy !== saved.policy) {
      lines.push(t('settings:review.change.company', { from: policyLabel(t, saved.policy), to: policyLabel(t, values.policy) }));
    }
    for (const row of ROWS) {
      const from = saved.overrides[row.key] ?? INHERIT;
      const to = values.overrides[row.key] ?? INHERIT;
      if (from !== to) {
        lines.push(
          t('settings:review.change.type', {
            type: enumLabel(t, 'reviewDocumentType', row.key),
            from: policyLabel(t, from),
            to: policyLabel(t, to),
          }),
        );
      }
    }
    return lines;
  }, [values, saved, t]);

  const autoText = firm ? t('settings:review.option.auto.engaged', { firm: firm.name }) : t('settings:review.option.auto.selfManaged');
  const policyOptions = reviewPolicy.options.map((value) => ({
    value,
    label: enumLabel(t, 'reviewPolicy', value),
    description:
      value === 'auto'
        ? autoText
        : value === 'practice'
          ? firm
            ? t('settings:review.option.practice.firm', { firm: firm.name })
            : t('settings:review.option.practice.noFirm')
          : t(`settings:review.option.${value}`),
    // "By our accountant" needs an engaged accountant; a policy already saved stays selectable so it can be changed away from.
    disabled: !canEdit || (value === 'practice' && !firm && saved.policy !== 'practice'),
  }));

  const overrideOptions = (current: OverrideChoice) => [
    { value: INHERIT, label: t('settings:review.inherit') },
    ...(['practice', 'internal', 'none'] as const)
      .filter((value) => value !== 'practice' || firm !== null || current === 'practice')
      .map((value) => ({ value, label: enumLabel(t, 'reviewPolicy', value) })),
  ];

  const banner = bannerError(saver.error, [], FIELD_NAMES);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (changes.length > 0) setConfirming(true);
  }

  async function confirm() {
    await saver.save({
      expectedVersion: settings.version,
      policy: values.policy,
      overrides: ROWS.flatMap((row) => {
        const choice = values.overrides[row.key] ?? INHERIT;
        return choice === INHERIT ? [] : [{ documentType: row.key, policy: choice }];
      }),
    });
  }

  return (
    <SettingsFormCard
      onSubmit={submit}
      notices={
        <>
          {saver.conflict ? <SettingsConflictNotice onReload={() => void saver.reload()} reloading={saver.reloading} /> : null}
          {banner ? <Alert tone="danger" title={translateApiError(banner)} /> : null}
        </>
      }
      footer={<SectionFooter busy={saver.busy} readOnly={!canEdit} disabled={changes.length === 0} dirty={changes.length > 0} />}
    >
      <FormSection title={t('settings:review.company.heading')}>
        <RadioCards
          aria-label={t('settings:review.company.heading')}
          options={policyOptions}
          columns={2}
          value={values.policy}
          onValueChange={(v) => {
            saver.clearError();
            setValues((current) => ({ ...current, policy: v as ReviewPolicy }));
          }}
        />
        {values.policy === 'internal' ? <p className="text-sm text-text-muted">{t('settings:review.internalNote')}</p> : null}
      </FormSection>

      <FormSection title={t('settings:review.types.heading')} description={t('settings:review.types.description')}>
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
                  disabled={!canEdit}
                  aria-label={t('settings:review.types.policyFor', { type: label })}
                  onValueChange={(v) => {
                    saver.clearError();
                    setValues((current) => ({ ...current, overrides: { ...current.overrides, [row.key]: v as OverrideChoice } }));
                  }}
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
      </FormSection>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('settings:review.confirm.title')}
        description={
          <span className="flex flex-col gap-2">
            <span>{t('settings:review.confirm.description')}</span>
            {changes.map((line) => (
              <span key={line} className="font-medium text-text">
                {line}
              </span>
            ))}
          </span>
        }
        confirmLabel={t('settings:review.confirm.action')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={confirm}
      />
    </SettingsFormCard>
  );
}
