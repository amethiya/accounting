import { PARTY_STATES } from '@books/shared';

import { enumLabel, stateName, useStatementTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Combobox, FormField, SegmentedControl } from '../../../shared/ui/index.js';

export type MastersPartyKind = 'customer' | 'supplier' | 'both';

export interface NewMastersPartyFieldsProps {
  partyType: MastersPartyKind;
  onPartyTypeChange: (value: MastersPartyKind) => void;
  stateCode: string;
  onStateCodeChange: (value: string) => void;
  partyTypeError?: string | undefined;
  stateCodeError?: string | undefined;
  disabled?: boolean;
}

/**
 * The two fields the server needs to create a Masters party from a statement
 * party (M2-D16): Type (prefilled from the sides present, via
 * `defaultMastersPartyType`) and State (prefilled from the company's state).
 * Shared by the assign dialog and the party page's "Add to Masters".
 */
export function NewMastersPartyFields({
  partyType,
  onPartyTypeChange,
  stateCode,
  onStateCodeChange,
  partyTypeError,
  stateCodeError,
  disabled = false,
}: NewMastersPartyFieldsProps) {
  const { t } = useStatementTranslation();
  const partyTypeOptions = (['customer', 'supplier', 'both'] as const).map((value) => ({
    value,
    label: enumLabel(t, 'partyType', value),
  }));
  const stateOptions = PARTY_STATES.map((s) => ({
    value: s.code,
    label: t('masters:party.field.stateCode.option', { code: s.code, name: stateName(t, s.code) }),
  }));
  return (
    <div className="flex flex-col gap-4">
      <FormField
        label={t('masters:party.field.partyType.label')}
        required
        hint={t('statement:parties.newMastersParty.typeHint')}
        {...withDefined('error', partyTypeError)}
      >
        <SegmentedControl
          aria-label={t('masters:party.field.partyType.ariaLabel')}
          options={partyTypeOptions}
          value={partyType}
          onValueChange={(v) => onPartyTypeChange(v as MastersPartyKind)}
        />
      </FormField>
      <FormField label={t('statement:parties.newMastersParty.stateLabel')} required {...withDefined('error', stateCodeError)}>
        <Combobox
          aria-label={t('statement:parties.newMastersParty.stateAria')}
          options={stateOptions}
          value={stateCode || null}
          onValueChange={(v) => onStateCodeChange(v ?? '')}
          placeholder={t('masters:party.field.stateCode.placeholder')}
          disabled={disabled}
        />
      </FormField>
    </div>
  );
}
