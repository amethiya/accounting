import { PARTY_STATES } from '@books/shared';

import { stateName, useAppTranslation } from '../../../shared/i18n/index.js';
import { Select } from '../../../shared/ui/index.js';

export interface StateSelectProps {
  value: string;
  onChange: (code: string) => void;
  id?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
}

/** An Indian state by its GST code. */
export function StateSelect({ value, onChange, id, ...aria }: StateSelectProps) {
  const { t } = useAppTranslation(['common', 'enums']);
  return (
    <Select
      options={PARTY_STATES.map((s) => ({ value: s.code, label: stateName(t, s.code) }))}
      value={value}
      onValueChange={onChange}
      placeholder={t('common:record.pickState')}
      {...(id ? { id } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
    />
  );
}
