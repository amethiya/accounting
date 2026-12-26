import type { RefView, YardBillChargeView, YardBillQuery, YardBillView, YardChargeView, YardLotQuery, YardLotView, YardRegister, YardSaleView, YardSide } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Market yard data access. Every query filters `company_id`. Party, item and ledger names are read for display only. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
type Counted<T> = T & { total_rows?: string };
const uncounted = <T extends object>({ total_rows: _total, ...row }: Counted<T>) => row as unknown as T;
const ref = (alias: string) => `json_build_object('id', ${alias}.id, 'name', ${alias}.name)`;
const bill = (alias: string) => `CASE WHEN ${alias}.id IS NULL THEN NULL ELSE json_build_object('id', ${alias}.id, 'code', ${alias}.code) END`;

const CHARGES = `SELECT c.id, c.name, c.side, c.basis, trim_scale(c.rate)::text AS rate, c.treatment, ${ref('l')} AS ledger, c.status, c.version
  FROM yard_charges c JOIN ledgers l ON l.company_id = c.company_id AND l.id = c.ledger_id WHERE c.company_id = $1`;
export const listCharges = (db: Db) => many<YardChargeView>(db, `${CHARGES} ORDER BY c.side, (c.treatment = 'payable'), c.created_at, c.id`, [db.companyId]);
export const findCharge = (db: Db, id: string) => one<YardChargeView>(db, `${CHARGES} AND c.id = $2`, [db.companyId, id]);

/** A lot is sold when its bags are gone; loose goods, when their weight is. */
const LOT = `x.id, x.code, x.date, x.seller, x.item, x.bags, x.weight, x."soldBags", x."soldWeight", x."soldAmount", x.status, x.version, x.vehicle, x.note`;
const LOTS = `SELECT o.id, o.code, o.date::text AS date, ${ref('p')} AS seller, ${ref('i')} AS item, o.bags, trim_scale(o.weight)::text AS weight, s.bags AS "soldBags", trim_scale(s.weight)::text AS "soldWeight",
    s.amount::text AS "soldAmount", CASE WHEN o.voided_at IS NOT NULL THEN 'voided' WHEN (o.bags > 0 AND s.bags >= o.bags) OR (o.bags = 0 AND s.weight >= o.weight) THEN 'sold' ELSE 'open' END AS status,
    o.version, o.vehicle, o.note
  FROM yard_lots o JOIN parties p ON p.company_id = o.company_id AND p.id = o.seller_id JOIN items i ON i.company_id = o.company_id AND i.id = o.item_id,
  LATERAL (SELECT COALESCE(sum(bags), 0)::int AS bags, COALESCE(sum(weight), 0) AS weight, COALESCE(sum(amount), 0)::numeric(18,2) AS amount
             FROM yard_sales y WHERE y.company_id = o.company_id AND y.lot_id = o.id AND y.voided_at IS NULL) s
  WHERE o.company_id = $1`;
export type LotRow = YardLotView & { vehicle: string | null; note: string | null };
export const listLots = (db: Db, q: YardLotQuery) =>
  pageQuery<Counted<LotRow>, YardLotView>(
    db,
    q,
    `SELECT ${LOT}, count(*) OVER ()::text AS total_rows FROM (${LOTS} AND ($3::text IS NULL OR o.code ILIKE $3 OR o.vehicle ILIKE $3 OR p.name ILIKE $3 OR i.name ILIKE $3)) x
      WHERE x.status <> 'voided' AND ($2 = 'all' OR x.status = $2) ORDER BY x.date DESC, x.code DESC`,
    [db.companyId, q.status, likeTerm(q.search)],
    uncounted,
  );
export const findLot = (db: Db, id: string) => one<LotRow>(db, `SELECT ${LOT} FROM (${LOTS} AND o.id = $2) x`, [db.companyId, id]);

const SALE = `y.id, json_build_object('id', o.id, 'code', o.code) AS lot, y.date::text AS date, ${ref('sp')} AS seller, ${ref('bp')} AS buyer, ${ref('i')} AS item, y.bags, trim_scale(y.weight)::text AS weight,
  trim_scale(y.rate)::text AS rate, y.rate_per_kg AS "ratePerKg", y.amount::text AS amount, ${bill('bb')} AS "buyerBill", ${bill('sb')} AS "sellerBill", y.version`;
const SALES = `FROM yard_sales y JOIN yard_lots o ON o.company_id = y.company_id AND o.id = y.lot_id JOIN parties sp ON sp.company_id = o.company_id AND sp.id = o.seller_id
  JOIN parties bp ON bp.company_id = y.company_id AND bp.id = y.buyer_id JOIN items i ON i.company_id = o.company_id AND i.id = o.item_id
  LEFT JOIN yard_bills bb ON bb.company_id = y.company_id AND bb.id = y.buyer_bill_id LEFT JOIN yard_bills sb ON sb.company_id = y.company_id AND sb.id = y.seller_bill_id
  WHERE y.company_id = $1`;
export const salesOfLot = (db: Db, lotId: string) => many<YardSaleView>(db, `SELECT ${SALE} ${SALES} AND y.lot_id = $2 AND y.voided_at IS NULL ORDER BY y.seq`, [db.companyId, lotId]);
export const findSale = (db: Db, id: string) => one<YardSaleView>(db, `SELECT ${SALE} ${SALES} AND y.id = $2 AND y.voided_at IS NULL`, [db.companyId, id]);
const partyOf = (side: YardSide) => (side === 'buyer' ? 'y.buyer_id' : 'o.seller_id');
const billOf = (side: YardSide) => (side === 'buyer' ? 'y.buyer_bill_id' : 'y.seller_bill_id');
export const unbilled = (db: Db, side: YardSide, partyId: string, ids: string[] | null = null) =>
  many<YardSaleView>(
    db,
    `SELECT ${SALE} ${SALES} AND y.voided_at IS NULL AND ${partyOf(side)} = $2 AND ${billOf(side)} IS NULL AND ($3::uuid[] IS NULL OR y.id = ANY($3)) ORDER BY y.date, y.seq LIMIT 1000`,
    [db.companyId, partyId, ids],
  );
/** The goods of a bill. A voided bill lets go of its goods, so it lists none. */
export const salesOfBill = (db: Db, side: YardSide, billId: string) => many<YardSaleView>(db, `SELECT ${SALE} ${SALES} AND ${billOf(side)} = $2 ORDER BY y.date, y.seq`, [db.companyId, billId]);
export async function setBill(db: Db, side: YardSide, saleIds: string[], billId: string): Promise<number> {
  const column = side === 'buyer' ? 'buyer_bill_id' : 'seller_bill_id';
  const { rowCount } = await db.client.query(`UPDATE yard_sales SET ${column} = $3, version = version + 1, updated_at = now() WHERE company_id = $1 AND id = ANY($2::uuid[]) AND ${column} IS NULL AND voided_at IS NULL`, [db.companyId, saleIds, billId]);
  return rowCount ?? 0;
}
export async function releaseBill(db: Db, side: YardSide, billId: string): Promise<void> {
  const column = side === 'buyer' ? 'buyer_bill_id' : 'seller_bill_id';
  await db.client.query(`UPDATE yard_sales SET ${column} = NULL, version = version + 1, updated_at = now() WHERE company_id = $1 AND ${column} = $2`, [db.companyId, billId]);
}

/** Everyone who has goods to bill or ever had a bill on this side. */
export const listParties = (db: Db, side: YardSide) =>
  many<{ party: RefView; ledgerId: string | null; unbilledCount: number; unbilledAmount: string }>(
    db,
    `SELECT ${ref('p')} AS party, p.ledger_id AS "ledgerId", COALESCE(u.n, 0)::int AS "unbilledCount", COALESCE(u.amount, 0)::numeric(18,2)::text AS "unbilledAmount"
       FROM parties p
       LEFT JOIN (SELECT ${partyOf(side)} AS party_id, count(*) AS n, sum(y.amount) AS amount FROM yard_sales y JOIN yard_lots o ON o.company_id = y.company_id AND o.id = y.lot_id
                   WHERE y.company_id = $1 AND y.voided_at IS NULL AND ${billOf(side)} IS NULL GROUP BY 1) u ON u.party_id = p.id
      WHERE p.company_id = $1 AND (u.n > 0 OR EXISTS (SELECT 1 FROM yard_bills b WHERE b.company_id = $1 AND b.side = $2 AND b.party_id = p.id AND b.voided_at IS NULL))
      ORDER BY (COALESCE(u.n, 0) = 0), lower(p.name)`,
    [db.companyId, side],
  );

export type BillRow = YardBillView & { bags: number; weight: string; note: string | null; voidReason: string | null; voucherId: string | null };
const BILL = `b.id, b.code, b.side, b.date::text AS date, ${ref('p')} AS party, b.goods::text AS goods, b.charges_total::text AS "chargesTotal", b.total::text AS total, (b.voided_at IS NOT NULL) AS voided, b.version,
  b.bags, trim_scale(b.weight)::text AS weight, b.note, b.void_reason AS "voidReason", b.voucher_id AS "voucherId"`;
const BILLS = `FROM yard_bills b JOIN parties p ON p.company_id = b.company_id AND p.id = b.party_id WHERE b.company_id = $1`;
export const listBills = (db: Db, q: YardBillQuery) =>
  pageQuery<Counted<BillRow>, YardBillView>(
    db,
    q,
    `SELECT ${BILL}, count(*) OVER ()::text AS total_rows ${BILLS} AND ($2::text IS NULL OR b.side = $2) AND ($3::text IS NULL OR b.code ILIKE $3 OR p.name ILIKE $3) ORDER BY b.date DESC, b.created_at DESC, b.id`,
    [db.companyId, q.side ?? null, likeTerm(q.search)],
    uncounted,
  );
export const findBill = (db: Db, id: string) => one<BillRow>(db, `SELECT ${BILL} ${BILLS} AND b.id = $2`, [db.companyId, id]);
export const chargesOfBill = (db: Db, billId: string) =>
  many<YardBillChargeView>(db, `SELECT charge_id AS "chargeId", name, basis, trim_scale(rate)::text AS rate, amount::text AS amount, treatment FROM yard_bill_charges WHERE company_id = $1 AND bill_id = $2 ORDER BY line_no`, [db.companyId, billId]);

export const registerRows = (db: Db, from: string, to: string, limit: number) =>
  many<YardSaleView>(db, `SELECT ${SALE} ${SALES} AND y.voided_at IS NULL AND y.date BETWEEN $2::date AND $3::date ORDER BY y.date, y.seq LIMIT $4`, [db.companyId, from, to, limit]);
export const registerTotals = async (db: Db, from: string, to: string) =>
  (await one<YardRegister['totals'] & { count: number }>(
    db,
    `SELECT count(*)::int AS count, COALESCE(sum(bags), 0)::int AS bags, trim_scale(COALESCE(sum(weight), 0))::text AS weight, COALESCE(sum(amount), 0)::numeric(18,2)::text AS amount
       FROM yard_sales WHERE company_id = $1 AND voided_at IS NULL AND date BETWEEN $2::date AND $3::date`,
    [db.companyId, from, to],
  ))!;
export const chargeTotals = (db: Db, from: string, to: string) =>
  many<YardRegister['charges'][number]>(
    db,
    `SELECT c.id, c.name, c.side, c.treatment, sum(b.goods)::text AS goods, sum(x.amount)::text AS amount
       FROM yard_bill_charges x JOIN yard_bills b ON b.company_id = x.company_id AND b.id = x.bill_id JOIN yard_charges c ON c.company_id = x.company_id AND c.id = x.charge_id
      WHERE x.company_id = $1 AND b.voided_at IS NULL AND b.date BETWEEN $2::date AND $3::date GROUP BY c.id, c.name, c.side, c.treatment ORDER BY c.side, c.treatment, lower(c.name)`,
    [db.companyId, from, to],
  );
