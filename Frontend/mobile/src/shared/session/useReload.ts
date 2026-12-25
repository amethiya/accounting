import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useWorkspaceKey } from './useAccess';

/** Pulling a screen down loads it again: all it shows, or only `what`, the word after the workspace in a query key. */
export function useReload(what?: string): { onRefresh: () => void; refreshing: boolean } {
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void queryClient.refetchQueries({ queryKey: what ? [...key, what] : key, type: 'active' }).finally(() => setRefreshing(false));
  };
  return { onRefresh, refreshing };
}
