import { TASK_RULE_CLIENTS_MAX } from '@books/shared';
import { X } from 'lucide-react';

import { ClientPicker } from '../../../entities/engagement/index.js';
import type { PickedClient } from '../../../entities/engagement/index.js';
import { useTasksTranslation } from '../../../shared/i18n/index.js';

interface ChosenClientsProps {
  firmId: string | null;
  value: PickedClient[];
  onChange: (next: PickedClient[]) => void;
  /** Wired by the form. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Several clients: search and pick one at a time, each shown under the box with a button to take it out. */
export function ChosenClients({ firmId, value, onChange, ...wiring }: ChosenClientsProps) {
  const { t } = useTasksTranslation();
  return (
    <div className="flex flex-col gap-2">
      <ClientPicker
        {...wiring}
        firmId={firmId}
        value={null}
        exclude={new Set(value.map((c) => c.id))}
        disabled={value.length >= TASK_RULE_CLIENTS_MAX}
        placeholder={t('tasks:rule.companiesPlaceholder')}
        emptyText={t('tasks:form.clientEmpty')}
        onChange={(picked) => (picked ? onChange([...value, picked]) : undefined)}
      />
      {value.length > 0 ? (
        <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto" aria-label={t('tasks:rule.companiesChosen', { count: value.length })}>
          {value.map((c) => (
            <li key={c.id} className="flex max-w-full items-center gap-1 rounded-full border border-border bg-surface-muted py-0.5 pl-3 pr-1 text-sm">
              <span className="truncate">{c.name}</span>
              <button
                type="button"
                aria-label={t('tasks:rule.removeCompany', { name: c.name })}
                className="rounded-full p-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onChange(value.filter((x) => x.id !== c.id))}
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
