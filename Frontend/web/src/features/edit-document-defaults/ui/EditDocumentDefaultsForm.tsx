import type { SettingsView } from '@books/shared';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import {
  SectionFooter,
  SettingsFormCard,
  SettingsConflictNotice,
  bannerError,
  serverFieldText,
  useSectionSave,
} from '../../../entities/company-settings/index.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { putDocumentDefaults } from '../../../shared/api/settings.js';
import { translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Checkbox, FormField, Input, FormSection } from '../../../shared/ui/index.js';

interface Values {
  taxInclusivePricing: boolean;
  roundOffEnabled: boolean;
  ledger: LedgerOption | null;
  /** Typed text; digits only. */
  paymentTerms: string;
}

function toValues(settings: SettingsView): Values {
  const d = settings.documentDefaults;
  return {
    taxInclusivePricing: d.taxInclusivePricing,
    roundOffEnabled: d.roundOff.enabled,
    ledger: d.roundOff.ledger ? { id: d.roundOff.ledger.id, name: d.roundOff.ledger.name, groupName: '' } : null,
    paymentTerms: String(d.defaultPaymentTermsDays),
  };
}

const LEDGER_REASONS = ['SETTINGS_ROUND_OFF_LEDGER_REQUIRED', 'SETTINGS_ROUND_OFF_LEDGER_INVALID'] as const;
const FIELDS = ['roundOff', 'ledgerId', 'defaultPaymentTermsDays', 'taxInclusivePricing'] as const;

export interface EditDocumentDefaultsFormProps {
  settings: SettingsView;
  canEdit: boolean;
}

/** T-0903 D5: how documents are priced and rounded, and the default payment terms. */
export function EditDocumentDefaultsForm({ settings, canEdit }: EditDocumentDefaultsFormProps) {
  const { t } = useSettingsTranslation();
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const [submitted, setSubmitted] = useState(false);
  const saver = useSectionSave(putDocumentDefaults, t('settings:toast.saved'));

  // A save, a Reload or a change elsewhere brings a new version: show it.
  useEffect(() => {
    setValues(toValues(settings));
    setSubmitted(false);
  }, [settings]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    saver.clearError();
    setValues((current) => ({ ...current, [key]: value }));
  };

  const terms = values.paymentTerms === '' ? null : Number(values.paymentTerms);
  const termsError =
    terms === null
      ? t('validation:code.REQUIRED')
      : terms > 365
        ? t('validation:code.TOO_LARGE', { max: 365 })
        : (serverFieldText(saver.error, ['defaultPaymentTermsDays']) ?? undefined);
  const ledgerMissing = values.roundOffEnabled && values.ledger === null;
  const ledgerError =
    submitted && ledgerMissing
      ? t('errors:reason.SETTINGS_ROUND_OFF_LEDGER_REQUIRED')
      : serverFieldText(saver.error, ['ledgerId', 'roundOff.ledgerId'], LEDGER_REASONS);
  const banner = bannerError(saver.error, LEDGER_REASONS, FIELDS);

  const dirty = JSON.stringify(values) !== JSON.stringify(toValues(settings));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (ledgerMissing || terms === null || terms > 365) return;
    await saver.save({
      expectedVersion: settings.version,
      taxInclusivePricing: values.taxInclusivePricing,
      roundOff: { enabled: values.roundOffEnabled, ledgerId: values.ledger?.id ?? null },
      defaultPaymentTermsDays: terms,
    });
  }

  return (
    <SettingsFormCard
      onSubmit={(e) => void submit(e)}
      notices={
        <>
          {saver.conflict ? <SettingsConflictNotice onReload={() => void saver.reload()} reloading={saver.reloading} /> : null}
          {banner ? <Alert tone="danger" title={translateApiError(banner)} /> : null}
        </>
      }
      footer={<SectionFooter busy={saver.busy} readOnly={!canEdit} dirty={dirty} />}
    >

      <FormSection title={t('settings:documents.section.pricing')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
        <Checkbox
          label={t('settings:documents.taxInclusive.label')}
          hint={t('settings:documents.taxInclusive.hint')}
          checked={values.taxInclusivePricing}
          onChange={(e) => set('taxInclusivePricing', e.target.checked)}
        />
        <Checkbox
          label={t('settings:documents.roundOff.label')}
          hint={t('settings:documents.roundOff.hint')}
          checked={values.roundOffEnabled}
          onChange={(e) => set('roundOffEnabled', e.target.checked)}
        />
        {values.roundOffEnabled ? (
          <FormField
            id="settings-roundOffLedger"
            label={t('settings:documents.roundOffLedger.label')}
            required
            hint={t('settings:documents.roundOffLedger.hint')}
            {...withDefined('error', ledgerError)}
          >
            <LedgerCombobox
              value={values.ledger}
              onChange={(ledger) => set('ledger', ledger)}
              disabled={!canEdit}
              clearable
              placeholder={t('settings:documents.roundOffLedger.placeholder')}
            />
          </FormField>
        ) : null}
      </fieldset>
      </FormSection>

      <FormSection title={t('settings:documents.section.terms')}>
        <fieldset className="flex flex-col gap-4" disabled={!canEdit}>
        <FormField
          id="settings-paymentTerms"
          label={t('settings:documents.paymentTerms.label')}
          hint={t('settings:documents.paymentTerms.hint')}
          className="max-w-xs"
          {...withDefined('error', termsError)}
        >
          <Input
            inputMode="numeric"
            maxLength={3}
            value={values.paymentTerms}
            onChange={(e) => set('paymentTerms', e.target.value.replace(/\D/g, ''))}
          />
        </FormField>
      </fieldset>
      </FormSection>

    </SettingsFormCard>
  );
}
