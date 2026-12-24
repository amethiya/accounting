import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';

import { useAllLedgerGroups } from '../../../entities/ledger-group/index.js';
import { fetchAllMasterPages, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { Alert, Combobox, FormField, Skeleton } from '../../../shared/ui/index.js';
import { SETTLE_LEDGER } from '../model/settleTarget.js';
import type { SettleTargetType } from '../model/settleTarget.js';

/** A ledger as the journal prefill needs it: id, name and its group's name. */
export interface SettleLedger {
  id: string;
  name: string;
  groupName: string;
}

export interface SettleLedgerPickerProps {
  targetType: SettleTargetType;
  value: SettleLedger | null;
  onChange: (ledger: SettleLedger | null) => void;
  error?: string | undefined;
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The ledger the write-off goes to (T-4214 D2): the company's active expense ledgers for a sales invoice, income ledgers for a purchase
 * bill, with "Discount Allowed" / "Discount Received" picked when the company has one. Without any, it points to Masters to create one.
 */
export function SettleLedgerPicker({ targetType, value, onChange, error }: SettleLedgerPickerProps) {
  const { t } = useBankingTranslation();
  const companyKey = useCompanyKey();
  const { nature, suggest } = SETTLE_LEDGER[targetType];
  const groups = useAllLedgerGroups();
  const ledgers = useQuery({
    queryKey: [...mastersKeys.all(companyKey), 'ledgers', 'settle-picker'],
    queryFn: () => fetchAllMasterPages('ledgers', { status: 'active', pageSize: 200 }),
    staleTime: 30_000,
  });

  const options = useMemo(() => {
    const byGroup = new Map(groups.groups.map((g) => [g.id, g]));
    return (ledgers.data?.data ?? [])
      .filter((l) => byGroup.get(l.groupId)?.nature === nature)
      .map((l) => ({ id: l.id, name: l.name, groupName: byGroup.get(l.groupId)?.name ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [groups.groups, ledgers.data, nature]);
  const suggested = options.find((o) => suggest.test(o.name)) ?? null;

  // Pick the usual ledger once, when the list first arrives, unless the user already chose one.
  const applied = useRef(false);
  useEffect(() => {
    if (applied.current || !suggested) return;
    applied.current = true;
    if (value === null) onChange(suggested);
  }, [suggested, value, onChange]);

  if (ledgers.isPending || groups.isLoading) return <Skeleton className="h-10 w-full" />;
  if (ledgers.isError || groups.isError) return <Alert tone="danger" title={t('banking:settle.ledgerLoadError')} />;

  return (
    <div className="flex flex-col gap-2">
      <FormField
        label={t(targetType === 'sales_invoice' ? 'banking:settle.ledgerLabelSales' : 'banking:settle.ledgerLabelPurchase')}
        required
        {...(suggested && value?.id !== suggested.id ? { hint: t('banking:settle.ledgerSuggested', { name: suggested.name }) } : {})}
        {...(error ? { error } : {})}
      >
        <Combobox
          options={options.map((o) => ({ value: o.id, label: o.name, ...(o.groupName ? { hint: o.groupName } : {}) }))}
          value={value?.id ?? null}
          onValueChange={(next) => onChange(options.find((o) => o.id === next) ?? null)}
          placeholder={t('banking:settle.ledgerPlaceholder')}
          emptyText={t('banking:settle.ledgerEmpty')}
        />
      </FormField>
      {options.length === 0 ? (
        <p className="text-sm text-text-muted">
          {t('banking:settle.noLedger')}{' '}
          <Link to="/masters/ledgers" className={LINK_CLASS}>
            {t('banking:settle.createLedger')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
