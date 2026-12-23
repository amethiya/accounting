import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';

import { BILLING_KEY } from '../../entities/billing/index.js';
import { listClientsWithoutPlan } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Checkbox, Input, Spinner } from '../../shared/ui/index.js';

interface ClientTicksProps {
  value: string[];
  onChange: (next: string[]) => void;
  /** Wired by the form. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** The clients with no plan yet: search, then tick some or all of those shown. Ticks stay while the search changes. */
export function ClientTicks({ value, onChange, ...wiring }: ClientTicksProps) {
  const { t } = useAppTranslation('plans');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const clients = useQuery({ queryKey: [...BILLING_KEY, 'clients-without-plan', q], queryFn: ({ signal }) => listClientsWithoutPlan(q, signal), placeholderData: (previous) => previous });
  const shown = clients.data?.items ?? [];
  const tick = (ids: string[], on: boolean) => onChange(on ? [...new Set([...value, ...ids])] : value.filter((id) => !ids.includes(id)));

  return (
    <div className="flex flex-col gap-3">
      <Input {...wiring} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {clients.isError ? (
        <Alert tone="danger" title={translateApiError(clients.error)} />
      ) : clients.isPending ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <p className="text-sm text-text-muted">{t(q === '' ? 'clients.none' : 'customers.noMatch')}</p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{t('clients.legend')}</legend>
          <label className="flex items-center gap-3 border-b border-border pb-2 text-sm font-medium text-text">
            <Checkbox checked={shown.every((c) => value.includes(c.id))} onChange={(e) => tick(shown.map((c) => c.id), e.target.checked)} />
            {t('clients.all', { shown: shown.length, total: clients.data.total })}
          </label>
          <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto py-1">
            {shown.map((c) => (
              <li key={c.id}>
                <label className="flex items-center gap-3 text-sm text-text">
                  <Checkbox checked={value.includes(c.id)} onChange={(e) => tick([c.id], e.target.checked)} />
                  {c.name}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </div>
  );
}
