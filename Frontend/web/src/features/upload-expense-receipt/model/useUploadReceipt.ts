import type { ExpenseReceiptView } from '@books/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { checkReceiptFile, useInvalidateReceipts } from '../../../entities/expense-receipt/index.js';
import type { ReceiptFileProblem } from '../../../entities/expense-receipt/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { uploadReceipt } from '../../../shared/api/expenses.js';
import { translateApiError } from '../../../shared/i18n/index.js';

/** What the duplicate dialog links to; every part may be missing when the caller may not see the earlier receipt. */
export interface DuplicateReceipt {
  receiptId: string | null;
  expenseId: string | null;
  expenseNumber: string | null;
  /** Who uploaded the earlier copy and when (T-4201 D2); null when the caller may not learn it. */
  uploadedByName: string | null;
  uploadedAt: string | null;
}

export interface UseUploadReceiptOptions {
  /** Attach to this (draft) expense on the server; omitted, the receipt waits unlinked. Never typed in: it is the open expense. */
  expenseId?: string | undefined;
  onUploaded: (receipt: ExpenseReceiptView) => void;
}

/**
 * Uploads one receipt at a time (T-1512 D1, D2): checks size and type first, shows "Uploading" until the server answers
 * 202, can be cancelled (`AbortController`, also on unmount), and turns a 409 `EXPENSE_RECEIPT_DUPLICATE` into `duplicate`
 * for the dialog. Any other failure becomes translated `error` text.
 */
export function useUploadReceipt({ expenseId, onUploaded }: UseUploadReceiptOptions) {
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<ReceiptFileProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateReceipt | null>(null);
  const controller = useRef<AbortController | null>(null);
  const invalidate = useInvalidateReceipts();
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  useEffect(() => () => controller.current?.abort(), []);

  const upload = useCallback(
    async (file: File) => {
      setProblem(null);
      setError(null);
      const found = checkReceiptFile(file);
      if (found) {
        setProblem(found);
        return;
      }
      const abort = new AbortController();
      controller.current = abort;
      setUploading(true);
      try {
        const receipt = await uploadReceipt(file, { expenseId, signal: abort.signal });
        void invalidate();
        onUploadedRef.current(receipt);
      } catch (e) {
        if (abort.signal.aborted) return;
        // A duplicate of a receipt the caller may not see carries null params, which the shared envelope schema refuses: the client
        // then sees a bare 409 with no reason. On this endpoint that can only be the duplicate answer, shown without links.
        if (e instanceof ApiError && (e.reason === 'EXPENSE_RECEIPT_DUPLICATE' || (e.status === 409 && e.reason === undefined))) {
          const p = e.params ?? {};
          setDuplicate({
            receiptId: typeof p['receiptId'] === 'string' ? p['receiptId'] : null,
            expenseId: typeof p['expenseId'] === 'string' ? p['expenseId'] : null,
            expenseNumber: typeof p['expenseNumber'] === 'string' ? p['expenseNumber'] : null,
            uploadedByName: typeof p['uploadedByName'] === 'string' ? p['uploadedByName'] : null,
            uploadedAt: typeof p['uploadedAt'] === 'string' ? p['uploadedAt'] : null,
          });
        } else {
          setError(translateApiError(e));
        }
      } finally {
        if (controller.current === abort) controller.current = null;
        setUploading(false);
      }
    },
    [expenseId, invalidate],
  );

  const cancel = useCallback(() => {
    controller.current?.abort();
    setUploading(false);
  }, []);
  const clearDuplicate = useCallback(() => setDuplicate(null), []);
  const clearMessages = useCallback(() => {
    setProblem(null);
    setError(null);
  }, []);
  return { upload, uploading, cancel, problem, error, duplicate, clearDuplicate, clearMessages };
}
