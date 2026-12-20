import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/**
 * What the signed-in user may do with a receipt (T-1512 permission keys, T-1505 D8). Fail closed: an unknown permission or
 * user hides the control. The server checks the same rules again.
 */
export function useReceiptPermissions() {
  const canCreate = usePermission('expenses.create');
  const canEdit = usePermission('expenses.edit');
  const canApprove = usePermission('expenses.approve');
  const userId = useSessionStore((s) => s.user?.id ?? null);
  return {
    canRetry: canCreate,
    canUnlink: canEdit,
    /** The uploader, or an approver, and only with `expenses.edit`. */
    canRemove: (uploadedById: string): boolean => canEdit && (canApprove || (userId !== null && userId === uploadedById)),
  };
}
