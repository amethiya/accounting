import { useMemo } from 'react';

import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Combobox } from '../../../shared/ui/index.js';
import type { SalesAgentOption } from '../model/form.js';
import { useSalesAgents } from '../model/queries.js';

export interface SalesAgentComboboxProps {
  value: SalesAgentOption | null;
  /** The agent comes with their usual commission, ready to be changed for this sale. */
  onChange: (agent: SalesAgentOption | null) => void;
  id?: string | undefined;
  disabled?: boolean | undefined;
  /** The review screen's client. */
  companyId?: string | undefined;
}

/** Picks an active agent; the one already chosen stays in the list after they leave. */
export function SalesAgentCombobox({ value, onChange, id, disabled, companyId }: SalesAgentComboboxProps) {
  const { t } = useSalesTranslation();
  const agents = useSalesAgents(true, companyId);
  const options = useMemo(() => {
    const list = (agents.data ?? [])
      .filter((a) => a.status === 'active' || a.id === value?.id)
      .map((a) => ({ value: a.id, label: a.name, hint: t('sales:agent.percent', { percent: a.commissionPercent }) }));
    return value && !list.some((o) => o.value === value.id) ? [...list, { value: value.id, label: value.name }] : list;
  }, [agents.data, value, t]);
  return (
    <Combobox
      options={options}
      value={value?.id ?? null}
      onValueChange={(next) => {
        const picked = agents.data?.find((a) => a.id === next);
        if (!next) onChange(null);
        else if (picked && next !== value?.id) onChange({ id: picked.id, name: picked.name, commissionPercent: picked.commissionPercent });
      }}
      loading={agents.isLoading}
      clearable
      placeholder={t('sales:agent.placeholder')}
      emptyText={t('sales:agent.none')}
      {...withDefined('id', id)}
      {...withDefined('disabled', disabled)}
    />
  );
}
