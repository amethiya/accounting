import { useAppTranslation } from '../../shared/i18n/index.js';
import type { PersonErrors, PersonFields } from '../../shared/lib/person-fields.js';
import { FormField, Input } from '../../shared/ui/index.js';

export interface PersonInputsProps {
  value: PersonFields;
  errors: PersonErrors;
  onChange: (value: PersonFields) => void;
}

/** Name, e-mail and mobile of the person being invited. */
export function PersonInputs({ value, errors, onChange }: PersonInputsProps) {
  const { t } = useAppTranslation('partners');
  return (
    <>
      <FormField label={t('person.fullName')} required {...(errors.fullName ? { error: errors.fullName } : {})}>
        <Input autoComplete="off" value={value.fullName} onChange={(e) => onChange({ ...value, fullName: e.target.value })} />
      </FormField>
      <FormField label={t('person.email')} required {...(errors.email ? { error: errors.email } : {})}>
        <Input type="email" autoComplete="off" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} />
      </FormField>
      <FormField label={t('person.phone')} hint={t('person.phoneHint')} required {...(errors.phone ? { error: errors.phone } : {})}>
        <Input type="tel" inputMode="tel" autoComplete="off" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
      </FormField>
    </>
  );
}
