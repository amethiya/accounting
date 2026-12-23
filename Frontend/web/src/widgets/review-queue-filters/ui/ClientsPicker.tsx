import { X } from 'lucide-react';
import { useState } from 'react';

import { useReviewQueueClients } from '../../../entities/review-queue/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface ClientsPickerProps {
  id: string;
  /** Ids of the chosen clients. */
  value: readonly string[];
  nameOf: (id: string) => string;
  /** Hands over a chosen client's name, so its tag can show it. */
  onPicked: (client: { id: string; name: string }) => void;
  onChange: (ids: string[]) => void;
}

/** Several clients, each found by typing: the server searches, because a firm can have a thousand. */
export function ClientsPicker({ id, value, nameOf, onPicked, onChange }: ClientsPickerProps) {
  const { t } = useReviewTranslation();
  const [typed, setTyped] = useState('');
  const clients = useReviewQueueClients(useDebouncedValue(typed, 250), true);
  const found = (clients.data?.data ?? []).filter((c) => !value.includes(c.company.id));

  return (
    <div className="flex flex-col gap-2">
      <Combobox
        id={id}
        aria-label={t('review:inbox.filter.client')}
        options={found.map((c) => ({
          value: c.company.id,
          label: c.company.name,
          hint: t('review:inbox.filter.clientWaiting', { count: c.submittedCount }),
        }))}
        value={null}
        onValueChange={(next) => {
          const client = found.find((c) => c.company.id === next)?.company;
          if (!client) return;
          onPicked({ id: client.id, name: client.name });
          onChange([...value, client.id]);
          setTyped('');
        }}
        onSearchChange={setTyped}
        loading={clients.isFetching}
        placeholder={t('review:inbox.filter.clientPlaceholder')}
        emptyText={t('review:inbox.filter.clientEmpty')}
      />
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((client) => (
            <li key={client} className="inline-flex items-center gap-1 rounded-full bg-primary-subtle py-0.5 pl-2.5 pr-1 text-sm text-primary">
              {nameOf(client)}
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x !== client))}
                aria-label={t('review:inbox.filter.removeClient', { name: nameOf(client) })}
                className="rounded-full p-0.5 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
