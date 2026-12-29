import type { EwayBill, EwayPlace, EwayTransporter } from '@books/shared';
import type { PoolClient } from 'pg';

import { many, one, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export const listPlaces = (db: Db) =>
  many<EwayPlace>(
    db,
    `SELECT id, name, address, place, pincode, state_code::text AS "stateCode", registered, is_default AS "isDefault", status, version
       FROM eway_places WHERE company_id = $1 ORDER BY status, is_default DESC, lower(name)`,
    [db.companyId],
  );

export const clearDefaultPlace = (db: Db, exceptId: string | null) =>
  db.client.query(`UPDATE eway_places SET is_default = false, version = version + 1, updated_at = now() WHERE company_id = $1 AND is_default AND id IS DISTINCT FROM $2::uuid`, [db.companyId, exceptId]);

export const listTransporters = (db: Db) =>
  many<EwayTransporter>(
    db,
    `SELECT id, name, transporter_id AS "transporterId", phone, status, version FROM eway_transporters WHERE company_id = $1 ORDER BY status, lower(name)`,
    [db.companyId],
  );

export const getOwnStateLimit = async (db: Db): Promise<string | null> =>
  (await one<{ limit: string | null }>(db, `SELECT own_state_limit::text AS "limit" FROM eway_settings WHERE company_id = $1`, [db.companyId]))?.limit ?? null;

export const setOwnStateLimit = (db: Db, limit: string | null, userId: string) =>
  db.client.query(
    `INSERT INTO eway_settings (company_id, own_state_limit, updated_by) VALUES ($1, $2, $3)
     ON CONFLICT (company_id) DO UPDATE SET own_state_limit = EXCLUDED.own_state_limit, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [db.companyId, limit, userId],
  );

export type BillRow = Omit<EwayBill, 'fileMadeAt' | 'cancelledAt'> & { documentId: string; fileMadeAt: Date | null; cancelledAt: Date | null };

export const listBills = (db: Db, documentIds: string[], liveOnly = true) =>
  many<BillRow>(
    db,
    `SELECT b.id, b.document_id AS "documentId", b.place_id AS "placeId", p.name AS "placeName", b.to_address AS "toAddress", b.to_place AS "toPlace", b.to_pincode AS "toPincode",
            b.to_state_code::text AS "toStateCode", b.reason, b.reason_text AS "reasonText", b.mode, b.distance_km AS "distanceKm", b.transporter_id AS "transporterId",
            t.name AS "transporterName", b.transport_doc_number AS "transportDocNumber", b.transport_doc_date::text AS "transportDocDate", b.vehicle_number AS "vehicleNumber",
            b.over_dimensional AS "overDimensional", b.number, b.source, b.is_practice AS practice, b.date::text AS date, b.valid_until::text AS "validUntil", b.file_made_at AS "fileMadeAt",
            b.cancelled_at AS "cancelledAt", b.cancel_reason AS "cancelReason", b.version
       FROM eway_bills b
       JOIN eway_places p ON p.company_id = b.company_id AND p.id = b.place_id
       LEFT JOIN eway_transporters t ON t.company_id = b.company_id AND t.id = b.transporter_id
      WHERE b.company_id = $1 AND b.document_id = ANY($2::uuid[]) AND (NOT $3 OR b.cancelled_at IS NULL)
      ORDER BY b.created_at DESC`,
    [db.companyId, documentIds, liveOnly],
  );

export const markFileMade = (db: Db, billIds: string[]) =>
  db.client.query(`UPDATE eway_bills SET file_made_at = now() WHERE company_id = $1 AND id = ANY($2::uuid[])`, [db.companyId, billIds]);

/** Takes practice numbers off and keeps the details, for one bill or, for the platform, in every company. */
export async function clearPractice(client: PoolClient, only?: { companyId: string; id: string }): Promise<void> {
  await client.query(
    `UPDATE eway_bills SET number = NULL, date = NULL, valid_until = NULL, source = 'typed', is_practice = false, version = version + 1, updated_at = now()
      WHERE is_practice AND ($1::uuid IS NULL OR (company_id = $1 AND id = $2))`,
    [only?.companyId ?? null, only?.id ?? null],
  );
}
