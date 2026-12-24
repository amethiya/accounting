import type { ReactNode } from 'react';

import { useMasterList } from '../../entities/master/index.js';
import { StatementPartyCombobox, useStatementParty } from '../../entities/statement-party/index.js';
import type { PartyChoice } from '../../entities/statement-party/index.js';
import type { TxnFilterFields } from '../../entities/statement-txn/index.js';
import { useStatementUpload } from '../../entities/statement-upload/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { usePickedOptions } from '../../shared/hooks/usePickedOptions.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import { TableToolbar } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The party filter's word for rows whose party the reader could not tell. */
const NO_PARTY = 'none';

export interface StatementFilterBarProps {
  /** The filters in use, from the address bar. */
  fields: TxnFilterFields;
  onApply: (fields: TxnFilterFields) => void;
  searchInput: string;
  onSearchChange: (value: string) => void;
  /** How many rows have no known party, shown in the party list. */
  unidentifiedCount: number | undefined;
  /** Already worded, e.g. "128 transactions". */
  resultCount?: ReactNode;
}

/** Search and filters of the bank transactions (T-0411 WP-C). */
export function StatementFilterBar({ fields, onApply, searchInput, onSearchChange, unidentifiedCount, resultCount }: StatementFilterBarProps) {
  const { t } = useStatementTranslation();
  const canViewMasters = usePermission('masters.view');
  // Never asked for without the permission: the server would refuse.
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 }, { enabled: canViewMasters });
  const upload = useStatementUpload(fields.uploadId ?? null);

  const partyId = fields.detectedPartyId;
  const party = useStatementParty(partyId && UUID.test(partyId) ? partyId : null);
  const parties = usePickedOptions((id) => ({ id, name: (id === partyId && party.data?.name) || t('statement:txns.filter.party.loading') }));
  const partyChoice = (id: string | undefined): PartyChoice | null => {
    if (id === NO_PARTY) return { kind: 'none' };
    const known = parties.find(id);
    return known && { kind: 'existing', ...known };
  };

  const filterFields: FilterField[] = [
    {
      type: 'custom',
      name: 'detectedPartyId',
      label: t('statement:txns.filter.party.label'),
      format: (id) => (id === NO_PARTY ? t('statement:txns.filter.party.none') : (parties.find(id)?.name ?? '')),
      render: ({ value, onChange }) => (
        <StatementPartyCombobox
          variant="filter"
          hasUnassigned
          unidentifiedCount={unidentifiedCount}
          value={partyChoice(value)}
          placeholder={t('statement:txns.filter.party.placeholder')}
          aria-label={t('statement:txns.filter.party.label')}
          onChange={(next) => {
            if (next?.kind === 'existing') parties.remember({ id: next.id, name: next.name });
            onChange(next?.kind === 'existing' ? next.id : next?.kind === 'none' ? NO_PARTY : null);
          }}
        />
      ),
    },
    {
      type: 'select',
      name: 'direction',
      label: t('statement:txns.filter.direction.label'),
      options: (['debit', 'credit'] as const).map((value) => ({ value, label: t(`statement:txns.filter.direction.${value}`) })),
    },
    {
      type: 'select',
      name: 'flags',
      label: t('statement:txns.filter.flags.label'),
      options: [
        { value: 'low_confidence', label: enumLabel(t, 'statementTxnFlag', 'low_confidence') },
        { value: 'balance_mismatch', label: enumLabel(t, 'statementTxnFlag', 'balance_mismatch') },
        { value: 'duplicate', label: t('statement:txns.filter.flags.duplicates') },
      ],
    },
    {
      type: 'select',
      name: 'filledBy',
      label: t('statement:txns.filter.filledBy.label'),
      options: [{ value: 'rule', label: t('statement:txns.filter.filledBy.rule') }],
    },
    { type: 'daterange', label: t('statement:txns.filter.dates'), from: 'dateFrom', to: 'dateTo' },
    {
      type: 'select',
      name: 'bankAccountId',
      hidden: !canViewMasters && !fields.bankAccountId,
      label: t('statement:txns.filter.bankAccount.label'),
      placeholder: t('statement:txns.filter.bankAccount.all'),
      options: (accounts.data?.data ?? []).map((account) => ({ value: account.id, label: account.name })),
    },
    // Set by a link from the uploads list, so it is here only to be taken off.
    {
      type: 'checkbox',
      name: 'uploadId',
      on: fields.uploadId,
      hidden: !fields.uploadId,
      label: t('statement:txns.filter.uploadChip.label', {
        name: upload.data?.originalFilename ?? t('statement:txns.filter.uploadChip.fallback'),
      }),
    },
  ];

  return (
    <TableToolbar
      search={{ value: searchInput, onChange: onSearchChange, placeholder: t('statement:txns.filter.search.placeholder') }}
      filters={{
        fields: filterFields,
        values: { ...fields },
        onApply: (values) =>
          onApply({
            ...fields,
            ...(Object.fromEntries(Object.entries(values).map(([name, value]) => [name, value ?? undefined])) as TxnFilterFields),
          }),
        onClear: () => onApply({}),
      }}
      resultCount={resultCount}
    />
  );
}
