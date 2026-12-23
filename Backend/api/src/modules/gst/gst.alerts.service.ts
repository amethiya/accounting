import { GST_RETURN_TYPES, periodRange, quarterOfMonth, type GstReturnType } from '@books/shared';
import type { PoolClient } from 'pg';

import * as periodsRepo from './gst.periods.repository.js';
import { dueOf, loadDueDays } from './gst.periods.service.js';
import * as settingsRepo from './gst.settings.repository.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2601 - the returns a company has not filed for the period being filed now (last month, or its quarter), with their
 * due dates. Read-only, no caller: used by the daily due-date check in a company session. Nothing is filed or posted.
 */
export interface UnfiledReturn {
  returnType: GstReturnType;
  period: string;
  dueOn: string;
}

export async function unfiledReturns(client: PoolClient, companyId: string, today: string): Promise<UnfiledReturn[]> {
  const profile = await tenancyService.getCompanyTaxProfile(client, companyId);
  if (!profile.gstin || !profile.stateCode) return [];
  const frequency = (await settingsRepo.findSettings(client, companyId, false))?.returnFrequency ?? 'monthly';
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const month = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const period = frequency === 'quarterly' ? quarterOfMonth(month) : month;
  const [rows, days] = await Promise.all([
    periodsRepo.listForPeriods(client, companyId, [period]),
    loadDueDays({ client }, periodRange(period).to),
  ]);
  return GST_RETURN_TYPES.flatMap((returnType) => {
    const status = rows.find((r) => r.returnType === returnType)?.status ?? 'open';
    return status === 'filed' ? [] : [{ returnType, period, dueOn: dueOf(returnType, period, status, days, today).date }];
  });
}
