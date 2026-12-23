import type { SettingsView } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { getDocumentDefaults, getSettings, settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { toast } from '../../../shared/ui/index.js';

/**
 * All sections of the company's settings (`settings.view`). Never served stale: every screen
 * mount re-reads, because each save sends the `version` it last saw (T-0903 D2).
 */
export function useCompanySettings() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('settings.view');
  return useQuery({
    queryKey: settingsKeys.main(companyKey),
    queryFn: ({ signal }) => getSettings(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/**
 * What a document form needs and nothing more (`company.view`, which every company role holds),
 * so document entry never depends on settings access. Document forms (M5+) read this hook (D8).
 */
export function useDocumentDefaults(enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('company.view');
  return useQuery({
    queryKey: settingsKeys.documentDefaults(companyKey),
    queryFn: ({ signal }) => getDocumentDefaults(signal),
    enabled: enabled && allowed && companyKey !== '',
    staleTime: 60_000,
  });
}

export function isVersionConflict(error: unknown): boolean {
  return error instanceof ApiError && error.reason === 'SETTINGS_VERSION_CONFLICT';
}

export interface SectionSave<B> {
  save: (body: B) => Promise<boolean>;
  busy: boolean;
  error: ApiError | null;
  /** The server answered 409 `SETTINGS_VERSION_CONFLICT`. */
  conflict: boolean;
  clearError: () => void;
  /** Re-reads the settings; the form shows the server's current values and nothing is re-applied silently. */
  reload: () => Promise<void>;
  reloading: boolean;
}

/**
 * One section's save (T-0903 D2): the full section goes out with the `version` last read; on
 * success the response (the whole settings view) replaces the cache and the document-defaults
 * read model is dropped; on a 409 the form keeps what was typed and offers Reload.
 */
export function useSectionSave<B>(send: (body: B) => Promise<SettingsView>, savedMessage: string): SectionSave<B> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const [busy, setBusy] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const save = useCallback(
    async (body: B): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        const view = await send(body);
        queryClient.setQueryData(settingsKeys.main(companyKey), view);
        await queryClient.invalidateQueries({ queryKey: settingsKeys.documentDefaults(companyKey) });
        toast({ tone: 'success', title: savedMessage });
        return true;
      } catch (caught) {
        if (caught instanceof ApiError) setError(caught);
        else throw caught;
        return false;
      } finally {
        setBusy(false);
      }
    },
    [send, queryClient, companyKey, savedMessage],
  );

  const reload = useCallback(async () => {
    setReloading(true);
    try {
      await queryClient.refetchQueries({ queryKey: settingsKeys.main(companyKey) });
      setError(null);
    } finally {
      setReloading(false);
    }
  }, [queryClient, companyKey]);

  return {
    save,
    busy,
    error,
    conflict: isVersionConflict(error),
    clearError: () => setError(null),
    reload,
    reloading,
  };
}
