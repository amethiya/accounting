import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createGstVoucher, gstKeys, transitionGstReturn } from '../../../shared/api/gst.js';
import type { GstReturnAction, GstReturnTypeValue } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';

/** A status change drops every cached GST read of this company: the status bar, the calendar and the drift view all depend on it. */
export function useTransitionGstReturn(type: GstReturnTypeValue, period: string) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: (input: { action: GstReturnAction; body: Parameters<typeof transitionGstReturn>[3] }) =>
      transitionGstReturn(type, period, input.action, input.body),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: gstKeys.company(companyKey) });
    },
  });
}

/** A set-off or payment draft is a new voucher: the period row (voucher links) and the voucher lists change. */
export function useCreateGstVoucher(period: string) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const invalidateAccounting = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: Parameters<typeof createGstVoucher>[1]) => createGstVoucher(period, body),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: gstKeys.company(companyKey) });
      void invalidateAccounting();
    },
  });
}
