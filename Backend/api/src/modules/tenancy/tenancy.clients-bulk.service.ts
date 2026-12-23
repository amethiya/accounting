import { gstinShape, panShape, stateCodeShape, VALIDATION_CODES, type BulkClientsBody, type BulkClientsResult, type CreateClientBody } from '@books/shared';
import type { PoolClient } from 'pg';

import { createClient, resolveFirmReach } from './tenancy.engagements.service.js';
import * as repo from './tenancy.repository.js';
import { withTemporaryScope, type Actor } from './tenancy.service.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';

/**
 * M44: add many client companies to a CA firm at once (a new partner bringing its existing clients).
 * Every row is checked first; nothing is created unless all rows are clean. Creation goes through the ordinary
 * "create client" service, so each company gets its defaults, engagement and audit entries.
 */
type Row = BulkClientsResult['rows'][number];

const nullable = (value: string): string | null => (value === '' ? null : value);

/** A GSTIN carries the state (characters 1-2) and the PAN (characters 3-12): fill blanks from it, reject disagreement. */
function checkRow(input: BulkClientsBody['rows'][number], index: number): Row {
  const issues: Row['issues'] = [];
  const gstin = nullable(input.gstin.toUpperCase());
  let pan = nullable(input.pan.toUpperCase());
  // Excel drops the leading zero of a state code typed as a number.
  let stateCode = nullable(/^\d$/.test(input.stateCode) ? `0${input.stateCode}` : input.stateCode);

  if (input.name === '') issues.push({ field: 'name', code: VALIDATION_CODES.REQUIRED });
  const gstinOk = gstin !== null && gstinShape.safeParse(gstin).success;
  if (gstin !== null && !gstinOk) issues.push({ field: 'gstin', code: VALIDATION_CODES.GSTIN_INVALID });
  if (stateCode !== null && !stateCodeShape.safeParse(stateCode).success) issues.push({ field: 'stateCode', code: VALIDATION_CODES.STATE_CODE_INVALID });
  else if (gstinOk && stateCode !== null && stateCode !== gstin.slice(0, 2)) issues.push({ field: 'stateCode', code: VALIDATION_CODES.GSTIN_STATE_MISMATCH });
  if (pan !== null && (!panShape.safeParse(pan).success || (gstinOk && pan !== gstin.slice(2, 12)))) issues.push({ field: 'pan', code: VALIDATION_CODES.PAN_INVALID });
  if (gstinOk) {
    stateCode ??= gstin.slice(0, 2);
    pan ??= gstin.slice(2, 12);
  }
  return { index, name: input.name, gstin, pan, stateCode, issues };
}

/** One client is known by its GSTIN; without one, by its name. */
const keyOf = (row: { name: string; gstin: string | null }): string => (row.gstin ? `gstin:${row.gstin}` : `name:${row.name.toLowerCase()}`);

export async function bulkCreateClients(
  client: PoolClient,
  userId: string,
  tenancy: TenancyContext,
  firmId: string,
  body: BulkClientsBody,
  actor: Actor,
): Promise<BulkClientsResult> {
  const firm = await resolveFirmReach(client, userId, tenancy, firmId);
  if (!firm.partnerId) throw new AppError('TENANCY_CA_FIRM_NO_PARTNER');

  const rows = body.rows.map(checkRow);
  // Only this firm's own clients are compared: another firm's client list must not leak through a duplicate message.
  const known = await withTemporaryScope(client, userId, tenancy, { scopeType: 'partner', companyId: null, partnerId: firm.partnerId }, () =>
    repo.listFirmClientKeys(client, firm.id),
  );
  const seen = new Set<string>();
  for (const existing of known) {
    if (existing.gstin) seen.add(`gstin:${existing.gstin.toUpperCase()}`);
    seen.add(`name:${existing.name.toLowerCase()}`);
  }
  for (const row of rows) {
    if (row.name === '') continue;
    const key = keyOf(row);
    if (seen.has(key)) row.issues.push({ field: row.gstin ? 'gstin' : 'name', code: VALIDATION_CODES.ALREADY_EXISTS });
    seen.add(key);
  }

  if (body.dryRun) return { created: 0, rows };
  if (rows.some((row) => row.issues.length > 0)) throw new AppError('TENANCY_BULK_CLIENTS_INVALID');

  for (const row of rows) {
    const legalName = nullable(body.rows[row.index]!.legalName);
    const input: CreateClientBody = {
      name: row.name,
      ...(legalName ? { legalName } : {}),
      ...(row.gstin ? { gstin: row.gstin } : {}),
      ...(row.pan ? { pan: row.pan } : {}),
      ...(row.stateCode ? { stateCode: row.stateCode } : {}),
    };
    await createClient(client, userId, tenancy, firmId, input, actor);
  }
  return { created: rows.length, rows };
}
