import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { notificationDestination } from './destination.js';
import { notificationKeys, readNotification } from '../../../shared/api/notifications.js';
import { actingKeyOf } from '../../../shared/hooks/useActingContext.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { switchActingContext } from '../../../shared/model/acting-context.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { toast } from '../../../shared/ui/index.js';

/**
 * Opens one alert: marks it read, switches to its company or firm when the user is working somewhere else, and goes to
 * the page. A failure is a toast, not page state, because switching replaces the page that asked.
 */
export function useOpenNotification(): { open: (id: string) => Promise<void>; opening: boolean } {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useAppTranslation('notifications');
  const [opening, setOpening] = useState(false);

  const open = useCallback(
    async (id: string) => {
      setOpening(true);
      try {
        const alert = await readNotification(id);
        void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
        const { context, path } = notificationDestination(alert.link);
        const session = useSessionStore.getState();
        if (actingKeyOf(session.actingContext ?? session.resolvedContext) === actingKeyOf(context)) void navigate(path);
        else await switchActingContext(context, () => void navigate(path, { flushSync: true }));
      } catch (error) {
        toast({ tone: 'danger', title: t('openFailed'), description: translateApiError(error) });
      } finally {
        setOpening(false);
      }
    },
    [navigate, queryClient, t],
  );
  return { open, opening };
}
