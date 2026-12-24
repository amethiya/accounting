import type { CreateVoucherBody, VoucherWriteView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { createVoucher } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';

/**
 * Creates a voucher as a draft or posted, idempotently (T-0805 D6). One `Idempotency-Key` is
 * minted when the form mounts and sent with every submission of that form until one succeeds,
 * so a double click or a retry after a network failure creates exactly one voucher. The key is
 * kept even if the user changes the entry between attempts: when an earlier attempt did reach
 * the server, the changed retry is refused as a key mismatch instead of creating a second
 * voucher (the server stores the key only on success, so a rejected attempt never blocks a
 * corrected one). A success rotates the key so the next voucher starts fresh.
 */
export function useCreateVoucher() {
  const key = useRef<string>(newIdempotencyKey());
  const invalidate = useInvalidateAccounting();

  const mutation = useMutation<VoucherWriteView, unknown, CreateVoucherBody>({
    mutationFn: (body) => createVoucher(body, key.current),
    onSuccess: () => {
      key.current = newIdempotencyKey();
      void invalidate();
    },
  });

  return mutation;
}
