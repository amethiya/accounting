import type { EinvoiceSupply, GovernmentNumberSource } from '@books/shared';
import type { PoolClient } from 'pg';

import { many, one, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface SettingsRow {
  on: boolean;
  fromDate: string | null;
  timeLimit: boolean;
}
export const getSettings = async (db: Db): Promise<SettingsRow> =>
  (await one<SettingsRow>(db, `SELECT is_on AS "on", from_date::text AS "fromDate", time_limit AS "timeLimit" FROM einvoice_settings WHERE company_id = $1`, [db.companyId])) ?? { on: false, fromDate: null, timeLimit: false };

export const saveSettings = (db: Db, s: SettingsRow, userId: string) =>
  db.client.query(
    `INSERT INTO einvoice_settings (company_id, is_on, from_date, time_limit, updated_by) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id) DO UPDATE SET is_on = EXCLUDED.is_on, from_date = EXCLUDED.from_date, time_limit = EXCLUDED.time_limit, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [db.companyId, s.on, s.fromDate, s.timeLimit, userId],
  );

export interface EinvoiceRecord {
  id: string;
  documentId: string;
  supply: EinvoiceSupply;
  /** Null until somebody saved the details; the customer's own record is used till then. */
  buyerAddress: string | null;
  buyerPlace: string | null;
  buyerPincode: string | null;
  shipPlace: string | null;
  shipPincode: string | null;
  countryCode: string | null;
  portCode: string | null;
  shippingBillNumber: string | null;
  shippingBillDate: string | null;
  fileMadeAt: Date | null;
  irn: string | null;
  ackNumber: string | null;
  ackAt: Date | null;
  signedQr: string | null;
  source: GovernmentNumberSource | null;
  practice: boolean;
  cancelledAt: Date | null;
  cancelReason: string | null;
  version: number;
}

export const listRecords = (db: Db, documentIds: string[]) =>
  many<EinvoiceRecord>(
    db,
    `SELECT id, document_id AS "documentId", supply, buyer_address AS "buyerAddress", buyer_place AS "buyerPlace", buyer_pincode AS "buyerPincode", ship_place AS "shipPlace",
            ship_pincode AS "shipPincode", country_code::text AS "countryCode", port_code AS "portCode", shipping_bill_number AS "shippingBillNumber", shipping_bill_date::text AS "shippingBillDate",
            file_made_at AS "fileMadeAt", irn, ack_number AS "ackNumber", ack_at AS "ackAt", signed_qr AS "signedQr", source, is_practice AS practice,
            cancelled_at AS "cancelledAt", cancel_reason AS "cancelReason", version
       FROM einvoices WHERE company_id = $1 AND document_id = ANY($2::uuid[])`,
    [db.companyId, documentIds],
  );

export const markFileMade = (db: Db, documentIds: string[], userId: string) =>
  db.client.query(
    `INSERT INTO einvoices (company_id, document_id, file_made_at, created_by, updated_by) SELECT $1, d, now(), $3, $3 FROM unnest($2::uuid[]) d
     ON CONFLICT (company_id, document_id) DO UPDATE SET file_made_at = now(), updated_at = now()`,
    [db.companyId, documentIds, userId],
  );

/** Takes the practice number off and keeps the details, in one company or, for the platform, in all of them. */
export async function clearPractice(client: PoolClient, only?: { companyId: string; id: string }): Promise<void> {
  await client.query(
    `UPDATE einvoices SET irn = NULL, ack_number = NULL, ack_at = NULL, signed_qr = NULL, source = NULL, is_practice = false, version = version + 1, updated_at = now()
      WHERE is_practice AND ($1::uuid IS NULL OR (company_id = $1 AND id = $2))`,
    [only?.companyId ?? null, only?.id ?? null],
  );
}
