import type { AdvanceAmounts } from './gst-advances.compute.js';
import { many, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface AdvanceRow extends AdvanceAmounts {
  id: string;
  receiptVoucherId: string;
  receiptNumber: string | null;
  date: string;
  partyId: string;
  partyName: string;
  placeOfSupply: string;
  regime: 'intra' | 'inter';
  taxRate: string;
  note: string | null;
  voucherId: string | null;
  cancelled: boolean;
  version: number;
}
export interface UseRow extends AdvanceAmounts {
  id: string;
  advanceId: string;
  invoiceId: string;
  invoiceNumber: string | null;
  date: string;
  voucherId: string | null;
}

const AMOUNTS = (a: string) => ['gross', 'taxable', 'igst', 'cgst', 'sgst', 'cess'].map((c) => `${a}.${c}::text AS ${c}`).join(', ');

export interface AdvanceFilter {
  id?: string;
  receiptVoucherId?: string;
  /** Dated on or before this day. */
  until?: string;
  liveOnly?: boolean;
}

export const listAdvances = (db: Db, f: AdvanceFilter = {}) =>
  many<AdvanceRow>(
    db,
    `SELECT a.id, a.receipt_voucher_id AS "receiptVoucherId", a.receipt_number AS "receiptNumber", a.date::text AS date, a.party_id AS "partyId",
            a.party_name AS "partyName", a.place_of_supply AS "placeOfSupply", a.regime, a.tax_rate::text AS "taxRate", ${AMOUNTS('a')}, a.note,
            a.voucher_id AS "voucherId", a.cancelled_at IS NOT NULL AS cancelled, a.version
       FROM gst_advances a
      WHERE a.company_id = $1 AND ($2::uuid IS NULL OR a.id = $2) AND ($3::uuid IS NULL OR a.receipt_voucher_id = $3)
        AND ($4::date IS NULL OR a.date <= $4) AND (NOT $5 OR a.cancelled_at IS NULL)
      ORDER BY a.date DESC, a.created_at DESC, a.id`,
    [db.companyId, f.id ?? null, f.receiptVoucherId ?? null, f.until ?? null, f.liveOnly ?? false],
  );

/** Uses that still count. An undone one stays in the table with its day and reason. */
export const listUses = (db: Db, f: { advanceIds?: string[]; invoiceId?: string } = {}) =>
  many<UseRow>(
    db,
    `SELECT u.id, u.advance_id AS "advanceId", u.invoice_id AS "invoiceId", u.invoice_number AS "invoiceNumber", u.date::text AS date, ${AMOUNTS('u')}, u.voucher_id AS "voucherId"
       FROM gst_advance_uses u
      WHERE u.company_id = $1 AND u.undone_at IS NULL AND ($2::uuid[] IS NULL OR u.advance_id = ANY($2)) AND ($3::uuid IS NULL OR u.invoice_id = $3)
      ORDER BY u.date, u.created_at, u.id`,
    [db.companyId, f.advanceIds ?? null, f.invoiceId ?? null],
  );
