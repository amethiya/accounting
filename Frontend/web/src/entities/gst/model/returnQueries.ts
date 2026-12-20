import { useQuery } from '@tanstack/react-query';

import { getGstDrift, getGstReturn, getGstr3b, gstKeys, listGstReturns } from '../../../shared/api/gst.js';
import type { GstReturnTypeValue } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** The GSTR-3B working for one period (`gst.view`). Pass `enabled: false` until the company is known to be registered. */
export function useGstr3b(period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.gstr3b(companyKey, period ?? ''),
    queryFn: ({ signal }) => getGstr3b(period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

/** Both returns of every period of a financial year (the calendar). `fy` is the FY start year; undefined is the current one. */
export function useGstReturns(fy: number | undefined, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.returns(companyKey, fy),
    queryFn: ({ signal }) => listGstReturns(fy, signal),
    enabled: allowed && enabled && companyKey !== '',
    staleTime: 0,
  });
}

/** Status, ARN, drift count and version of one return of one period. The `version` is what a transition sends back. */
export function useGstReturnPeriod(type: GstReturnTypeValue, period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.returnPeriod(companyKey, type, period ?? ''),
    queryFn: ({ signal }) => getGstReturn(type, period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

/** What changed since the return was filed. Fetched only while the drift drawer is open. */
export function useGstDrift(type: GstReturnTypeValue, period: string | null, enabled: boolean) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.drift(companyKey, type, period ?? ''),
    queryFn: ({ signal }) => getGstDrift(type, period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}
