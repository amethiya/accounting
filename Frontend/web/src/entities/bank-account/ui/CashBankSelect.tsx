import { useQuery } from '@tanstack/react-query';

import { getBankingDefaults } from '../../../shared/api/banking.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Select } from '../../../shared/ui/index.js';

export interface CashBankSelectProps {
  value: string;
  onChange: (ledgerId: string) => void;
  /** Adds a first choice that means "no account". */
  optional?: boolean | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  'aria-label'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  'aria-describedby'?: string | undefined;
}

const NONE = 'none';

/** The company's cash and bank accounts, by name. Reading them needs `banking.view`. */
export function CashBankSelect({ value, onChange, optional, id, disabled, ...aria }: CashBankSelectProps) {
  const { t } = useAppTranslation('common');
  const companyKey = useCompanyKey();
  const { data } = useQuery({ queryKey: ['module', companyKey, 'cash-bank'], queryFn: ({ signal }) => getBankingDefaults(signal), staleTime: 60_000 });
  const options = (data?.cashBankLedgers ?? []).map((l) => ({ value: l.id, label: l.bankAccount ? `${l.name} ••${l.bankAccount.accountNumberLast4}` : l.name }));
  return (
    <Select
      {...(id ? { id } : {})}
      {...(disabled ? { disabled } : {})}
      {...(aria['aria-label'] ? { 'aria-label': aria['aria-label'] } : {})}
      {...(aria['aria-invalid'] ? { 'aria-invalid': aria['aria-invalid'] } : {})}
      {...(aria['aria-describedby'] ? { 'aria-describedby': aria['aria-describedby'] } : {})}
      options={optional ? [{ value: NONE, label: t('record.none') }, ...options] : options}
      value={value === '' && optional ? NONE : value}
      onValueChange={(next) => onChange(next === NONE ? '' : next)}
    />
  );
}
