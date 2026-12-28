import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { senderMark, sendWaiting, useOutbox } from './outbox';
import { preferences } from '../../shared/session/storage';
import { useSession } from '../../shared/session/store';
import { useAccess } from '../../shared/session/useAccess';

const EVERY_MS = 20_000;

/** Sends what waits: when the app opens or comes back, and every few seconds while something is left. */
export function OutboxRunner() {
  const queryClient = useQueryClient();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const mark = useSession((s) => (s.workspace?.kind === 'company' ? senderMark(s.user?.id, s.workspace.id) : null));
  const { can } = useAccess();
  const maySend = can('portal.create');
  const waiting = useOutbox((s) => s.items.some((i) => !i.refused));
  const sent = useOutbox((s) => s.sent);

  useEffect(() => {
    if (mark && maySend) preferences.write('sender', mark);
  }, [mark, maySend]);
  useEffect(() => {
    if (!signedIn || !waiting) return undefined;
    void sendWaiting();
    const timer = setInterval(() => void sendWaiting(), EVERY_MS);
    const back = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sendWaiting();
    });
    return () => {
      clearInterval(timer);
      back.remove();
    };
  }, [signedIn, waiting]);
  useEffect(() => {
    if (sent > 0) void queryClient.invalidateQueries();
  }, [sent, queryClient]);
  return null;
}
