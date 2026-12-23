import { ChevronRight, Handshake, Server } from 'lucide-react';

import type { AdminScope } from '../../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';

export interface ScopeChooserProps {
  scopes: AdminScope[];
  onChoose: (scope: AdminScope) => void;
  busy: boolean;
  error: unknown;
}

/** The second sign-in step for someone who works in more than one place (M44). */
export function ScopeChooser({ scopes, onChoose, busy, error }: ScopeChooserProps) {
  const { t } = useAppTranslation('auth');
  return (
    <div className="flex flex-col gap-3">
      {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}
      <ul className="flex flex-col gap-2">
        {scopes.map((scope) => {
          const Icon = scope.scopeType === 'platform' ? Server : Handshake;
          return (
            <li key={`${scope.scopeType}:${scope.scopeId ?? ''}`}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChoose(scope)}
                className="flex w-full items-center gap-3 rounded-md border border-border bg-surface px-3 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-text">{scope.scopeType === 'platform' ? t('chooseScope.platform') : scope.name}</span>
                  <span className="truncate text-xs text-text-muted">{scope.roles.map((role) => role.name).join(', ')}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
