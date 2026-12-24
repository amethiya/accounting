import { useMutation } from '@tanstack/react-query';

import { useInvalidateInventoryDocs } from '../../../entities/inventory-doc/index.js';
import { postInventoryDoc } from '../../../shared/api/inventory.js';
import type { InventoryDocKind } from '../../../shared/api/inventory.js';

/** Posts a saved draft (`inventory.approve`). The server numbers it and writes the stock ledger. */
export function usePostInventoryDoc<K extends InventoryDocKind>(kind: K) {
  const invalidate = useInvalidateInventoryDocs();
  return useMutation({
    mutationFn: ({ id, expectedVersion }: { id: string; expectedVersion: number }) => postInventoryDoc(kind, id, expectedVersion),
    onSuccess: () => void invalidate(),
  });
}
