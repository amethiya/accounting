import type { SettingsView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useSettingsTranslation } from '../../../shared/i18n/index.js';
import { toast } from '../../../shared/ui/index.js';
import { SettingsConflictNotice } from '../ui/SettingsConflictNotice.js';

export interface SectionSave<B> {
  /** Give this to `SettingsForm` as `onSubmit`. */
  save: (body: B) => Promise<void>;
  /** "Someone else changed this", with a Reload button. Give this to `SettingsForm` as `notice`. */
  notice: ReactNode;
}

/**
 * Saves one settings section (T-0903 D2). Every save sends the version it last saw. When someone else saved first (409), what
 * was typed stays and Reload is offered. Any other error goes back to the form, which shows it.
 */
export function useSectionSave<B>(send: (body: B) => Promise<SettingsView>): SectionSave<B> {
  const { t } = useSettingsTranslation();
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);

  async function save(body: B) {
    setConflict(false);
    try {
      const view = await send(body);
      queryClient.setQueryData(settingsKeys.main(companyKey), view);
      await queryClient.invalidateQueries({ queryKey: settingsKeys.documentDefaults(companyKey) });
      toast({ tone: 'success', title: t('settings:toast.saved') });
    } catch (error) {
      if (!(error instanceof ApiError && error.reason === 'SETTINGS_VERSION_CONFLICT')) throw error;
      setConflict(true);
    }
  }

  async function reload() {
    setReloading(true);
    await queryClient.refetchQueries({ queryKey: settingsKeys.main(companyKey) });
    setReloading(false);
    setConflict(false);
  }

  return { save, notice: conflict ? <SettingsConflictNotice onReload={() => void reload()} reloading={reloading} /> : null };
}
