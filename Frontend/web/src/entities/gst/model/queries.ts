import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  getAllGstr1HsnRows,
  getGstReadiness,
  getGstSettings,
  getGstr1Section,
  getGstr1Summary,
  getRateClassifications,
  getUnitMappings,
  getUqcCodes,
  gstKeys,
} from '../../../shared/api/gst.js';
import type { Gstr1SectionParams } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** The company's GST choices (`gst.view`). Re-read on every mount: a save sends the `version` it last saw. */
export function useGstSettings() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.settings(companyKey),
    queryFn: ({ signal }) => getGstSettings(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/** What would make the GSTR-1 file fail, for one period. Works for an unregistered company (`registered: false`). */
export function useGstReadiness(period: string | null) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.readiness(companyKey, period ?? ''),
    queryFn: ({ signal }) => getGstReadiness(period ?? '', signal),
    enabled: allowed && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

/** GSTR-1 totals for one period. Pass `enabled: false` until the company is known to be registered. */
export function useGstr1Summary(period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.gstr1(companyKey, period ?? ''),
    queryFn: ({ signal }) => getGstr1Summary(period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
  });
}

export function useRateClassifications() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.rateClassifications(companyKey),
    queryFn: ({ signal }) => getRateClassifications(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

export function useUnitMappings() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.unitMappings(companyKey),
    queryFn: ({ signal }) => getUnitMappings(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
  });
}

/** The fixed UQC list; it changes only with a platform release. */
export function useUqcCodes() {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.uqcCodes(companyKey),
    queryFn: ({ signal }) => getUqcCodes(signal),
    enabled: allowed && companyKey !== '',
    staleTime: 10 * 60_000,
  });
}

/** One GSTR-1 section's rows for a period, paged on the server. Keeps the previous page on screen while the next one loads. */
export function useGstr1Section(section: string, period: string | null, params: Gstr1SectionParams = {}, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.gstr1Section(companyKey, period ?? '', section, params),
    queryFn: ({ signal }) => getGstr1Section(section, period ?? '', params, signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/** Every HSN summary row for a period, however many there are. */
export function useGstr1Hsn(period: string | null, enabled = true) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('gst.view');
  return useQuery({
    queryKey: gstKeys.gstr1Hsn(companyKey, period ?? ''),
    queryFn: ({ signal }) => getAllGstr1HsnRows(period ?? '', signal),
    enabled: allowed && enabled && companyKey !== '' && period !== null,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}
