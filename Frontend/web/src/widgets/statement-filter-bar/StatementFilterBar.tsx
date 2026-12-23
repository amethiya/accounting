import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { useMasterList } from '../../entities/master/index.js';
import { StatementPartyCombobox, useStatementParty } from '../../entities/statement-party/index.js';
import type { PartyChoice } from '../../entities/statement-party/index.js';
import { isInvertedDateRange } from '../../entities/statement-txn/index.js';
import type { TxnDirection, TxnFilterFields, TxnFlagFilter } from '../../entities/statement-txn/index.js';
import { useStatementUpload } from '../../entities/statement-upload/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import {
  BREAKPOINTS,
  Button,
  FilterBar,
  FormField,
  Input,
  Select,
  useMediaQuery,
} from '../../shared/ui/index.js';

const ANY = 'any';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only mounted with `masters.view`, so the bank-account list is never requested without it. */
function BankAccountSelect({ value, onChange }: { value: string | undefined; onChange: (id: string | undefined) => void }) {
  const { t } = useStatementTranslation();
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 });
  return (
    <FormField label={t('statement:txns.filter.bankAccount.label')}>
      <Select
        aria-label={t('statement:txns.filter.bankAccount.label')}
        options={[
          { value: ANY, label: t('statement:txns.filter.bankAccount.all') },
          ...(accounts.data?.data ?? []).map((account) => ({ value: account.id, label: account.name })),
        ]}
        value={value ?? ANY}
        onValueChange={(next) => onChange(next === ANY ? undefined : next)}
      />
    </FormField>
  );
}

interface FieldsProps {
  draft: TxnFilterFields;
  onChange: (next: TxnFilterFields) => void;
  unidentifiedCount: number | undefined;
}

/** The filter fields, rendered inline at `md`+ and inside a Sheet below it. They edit a draft; nothing applies until Apply. */
function FilterFields({ draft, onChange, unidentifiedCount }: FieldsProps) {
  const { t } = useStatementTranslation();
  const directionOptions = [
    { value: ANY, label: t('statement:txns.filter.any') },
    { value: 'debit', label: t('statement:txns.filter.direction.debit') },
    { value: 'credit', label: t('statement:txns.filter.direction.credit') },
  ];
  const flagOptions = [
    { value: ANY, label: t('statement:txns.filter.any') },
    { value: 'low_confidence', label: enumLabel(t, 'statementTxnFlag', 'low_confidence') },
    { value: 'balance_mismatch', label: enumLabel(t, 'statementTxnFlag', 'balance_mismatch') },
    { value: 'duplicate', label: t('statement:txns.filter.flags.duplicates') },
  ];
  const canViewMasters = usePermission('masters.view');
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const partyId = draft.detectedPartyId;
  const isUuid = partyId !== undefined && UUID.test(partyId);
  const lookup = useStatementParty(isUuid && picked?.id !== partyId ? partyId : null);

  let choice: PartyChoice | null = null;
  if (partyId === 'none') {
    choice = { kind: 'none' };
  } else if (isUuid && partyId) {
    choice = { kind: 'existing', id: partyId, name: picked?.id === partyId ? picked.name : (lookup.data?.name ?? t('statement:txns.filter.party.loading')) };
  }

  const inverted = isInvertedDateRange(draft);

  return (
    <div className="grid grid-cols-1 gap-3 md:flex md:flex-wrap md:items-start">
      <FormField label={t('statement:txns.filter.party.label')} className="md:w-64">
        <StatementPartyCombobox
          variant="filter"
          hasUnassigned
          unidentifiedCount={unidentifiedCount}
          value={choice}
          placeholder={t('statement:txns.filter.party.placeholder')}
          aria-label={t('statement:txns.filter.party.label')}
          onChange={(next) => {
            if (next?.kind === 'existing') setPicked({ id: next.id, name: next.name });
            onChange({ ...draft, detectedPartyId: next?.kind === 'existing' ? next.id : next?.kind === 'none' ? 'none' : undefined });
          }}
        />
      </FormField>
      <FormField label={t('statement:txns.filter.direction.label')}>
        <Select
          aria-label={t('statement:txns.filter.direction.label')}
          options={directionOptions}
          value={draft.direction ?? ANY}
          onValueChange={(next) => onChange({ ...draft, direction: next === ANY ? undefined : (next as TxnDirection) })}
        />
      </FormField>
      <FormField label={t('statement:txns.filter.flags.label')}>
        <Select
          aria-label={t('statement:txns.filter.flags.label')}
          options={flagOptions}
          value={draft.flags ?? ANY}
          onValueChange={(next) => onChange({ ...draft, flags: next === ANY ? undefined : (next as TxnFlagFilter) })}
        />
      </FormField>
      <FormField label={t('statement:txns.filter.filledBy.label')}>
        <Select
          aria-label={t('statement:txns.filter.filledBy.label')}
          options={[
            { value: ANY, label: t('statement:txns.filter.any') },
            { value: 'rule', label: t('statement:txns.filter.filledBy.rule') },
          ]}
          value={draft.filledBy ?? ANY}
          onValueChange={(next) => onChange({ ...draft, filledBy: next === 'rule' ? 'rule' : undefined })}
        />
      </FormField>
      <FormField label={t('statement:txns.filter.dateFrom.label')} {...withDefined('error', inverted ? t('statement:txns.filter.dateFrom.invalid') : undefined)}>
        <Input
          type="date"
          value={draft.dateFrom ?? ''}
          max={draft.dateTo}
          onChange={(e) => onChange({ ...draft, dateFrom: e.target.value || undefined })}
        />
      </FormField>
      <FormField label={t('statement:txns.filter.dateTo.label')} {...withDefined('error', inverted ? t('statement:txns.filter.dateTo.invalid') : undefined)}>
        <Input
          type="date"
          value={draft.dateTo ?? ''}
          min={draft.dateFrom}
          onChange={(e) => onChange({ ...draft, dateTo: e.target.value || undefined })}
        />
      </FormField>
      {canViewMasters ? (
        <BankAccountSelect value={draft.bankAccountId} onChange={(id) => onChange({ ...draft, bankAccountId: id })} />
      ) : null}
    </div>
  );
}

/** Chip label for the party filter: resolves the id to a name; "Unidentified" for `none`. */
function PartyChipLabel({ partyId }: { partyId: string }) {
  const { t } = useStatementTranslation();
  const isUuid = UUID.test(partyId);
  const lookup = useStatementParty(isUuid ? partyId : null);
  const name = partyId === 'none' ? t('statement:txns.filter.party.none') : (lookup.data?.name ?? t('statement:txns.filter.party.loading'));
  return <>{t('statement:txns.filter.chip.party', { name })}</>;
}

function BankAccountChipLabel({ bankAccountId }: { bankAccountId: string }) {
  const { t } = useStatementTranslation();
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 });
  const name = accounts.data?.data.find((a) => a.id === bankAccountId)?.name ?? t('statement:txns.filter.bankAccount.label');
  return <>{t('statement:txns.filter.chip.bankAccount', { name })}</>;
}

function UploadChipLabel({ uploadId }: { uploadId: string }) {
  const { t } = useStatementTranslation();
  const upload = useStatementUpload(uploadId);
  return <>{t('statement:txns.filter.uploadChip.label', { name: upload.data?.originalFilename ?? t('statement:txns.filter.uploadChip.fallback') })}</>;
}

export interface StatementFilterBarProps {
  /** The applied fields, from the URL. */
  fields: TxnFilterFields;
  onApply: (fields: TxnFilterFields) => void;
  /** Search applies immediately (debounced by the caller). */
  searchInput: string;
  onSearchChange: (value: string) => void;
  /** "Unidentified" row count for the party combobox, from the summary. */
  unidentifiedCount: number | undefined;
  /** Already formatted, e.g. "128 transactions". */
  resultCount?: ReactNode;
}

/**
 * The transactions filter bar (T-0411 WP-C, U1; T-4011 D3): the shared FilterBar
 * with search, one removable chip per applied field, Clear all and a result count.
 * The fields edit a draft and Apply writes it to the URL. Below `md` they sit in
 * the FilterBar's Filters sheet, where each change applies at once because the
 * sheet's own button only closes it.
 */
export function StatementFilterBar({ fields, onApply, searchInput, onSearchChange, unidentifiedCount, resultCount }: StatementFilterBarProps) {
  const { t } = useStatementTranslation();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const canViewMasters = usePermission('masters.view');
  const [draft, setDraft] = useState<TxnFilterFields>(fields);

  // Follow the URL when it changes from elsewhere (back/forward, a chip, a link).
  useEffect(() => {
    setDraft(fields);
  }, [fields]);

  const inverted = isInvertedDateRange(draft);

  function apply(next: TxnFilterFields) {
    if (isInvertedDateRange(next)) return;
    // The upload chip is not a draft field: it lives in the URL and is removed by its own control.
    onApply({ ...next, uploadId: fields.uploadId });
  }

  function change(next: TxnFilterFields) {
    setDraft(next);
    if (!isDesktop) apply(next);
  }

  const without = (key: keyof TxnFilterFields) => () => onApply({ ...fields, [key]: undefined });

  const chips = [
    ...(fields.detectedPartyId ? [{ key: 'party', label: <PartyChipLabel partyId={fields.detectedPartyId} />, onRemove: without('detectedPartyId') }] : []),
    ...(fields.direction
      ? [{ key: 'direction', label: t(`statement:txns.filter.direction.${fields.direction}`), onRemove: without('direction') }]
      : []),
    ...(fields.flags
      ? [
          {
            key: 'flags',
            label:
              fields.flags === 'duplicate'
                ? t('statement:txns.filter.flags.duplicates')
                : enumLabel(t, 'statementTxnFlag', fields.flags),
            onRemove: without('flags'),
          },
        ]
      : []),
    ...(fields.filledBy ? [{ key: 'filledBy', label: t('statement:txns.filter.filledBy.chip'), onRemove: without('filledBy') }] : []),
    ...(fields.dateFrom || fields.dateTo
      ? [
          {
            key: 'dates',
            label: t('statement:txns.filter.chip.dates', { from: fields.dateFrom ?? '…', to: fields.dateTo ?? '…' }),
            onRemove: () => onApply({ ...fields, dateFrom: undefined, dateTo: undefined }),
          },
        ]
      : []),
    ...(fields.bankAccountId
      ? [
          {
            key: 'bank',
            label: canViewMasters ? <BankAccountChipLabel bankAccountId={fields.bankAccountId} /> : t('statement:txns.filter.bankAccount.label'),
            onRemove: without('bankAccountId'),
          },
        ]
      : []),
    ...(fields.uploadId ? [{ key: 'upload', label: <UploadChipLabel uploadId={fields.uploadId} />, onRemove: without('uploadId') }] : []),
  ];

  return (
    <FilterBar
      search={{ value: searchInput, onChange: onSearchChange, placeholder: t('statement:txns.filter.search.placeholder') }}
      chips={chips}
      onClearAll={() => {
        setDraft({});
        onApply({});
      }}
      {...withDefined('resultCount', resultCount)}
    >
      <FilterFields draft={draft} onChange={change} unidentifiedCount={unidentifiedCount} />
      {isDesktop ? (
        <Button type="button" onClick={() => apply(draft)} disabled={inverted}>
          {t('statement:txns.filter.apply')}
        </Button>
      ) : null}
    </FilterBar>
  );
}
