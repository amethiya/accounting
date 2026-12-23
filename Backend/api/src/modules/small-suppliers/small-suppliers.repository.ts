import type { EnterpriseSize, SmallSupplierListQuery } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface SupplierRow {
  id: string;
  name: string;
  /** `null` = nothing recorded for this supplier yet. */
  size: EnterpriseSize | null;
  udyamNumber: string | null;
  isTrader: boolean;
  agreedDays: number | null;
  checkedOn: string | null;
  version: number;
  recordId: string | null;
}

const COLUMNS = `p.id, p.name, m.size, m.udyam_number AS "udyamNumber", COALESCE(m.is_trader, false) AS "isTrader", m.agreed_days AS "agreedDays",
  m.checked_on::text AS "checkedOn", COALESCE(m.version, 0) AS version, m.id AS "recordId"`;
const FROM = `FROM parties p LEFT JOIN supplier_msme m ON m.company_id = p.company_id AND m.party_id = p.id WHERE p.company_id = $1 AND p.party_type IN ('supplier', 'both')`;
const COVERED = `(m.size IN ('micro', 'small') AND NOT m.is_trader)`;

export const listSuppliers = (db: Db, q: SmallSupplierListQuery) =>
  pageQuery<SupplierRow, SupplierRow>(
    db,
    q,
    `SELECT ${COLUMNS}, count(*) OVER ()::text AS total_rows ${FROM} AND (p.status = 'active' OR m.id IS NOT NULL)
        AND ($2 = 'all' OR ($2 = 'covered' AND ${COVERED}) OR ($2 = 'not_asked' AND m.id IS NULL))
        AND ($3::text IS NULL OR p.name ILIKE $3 OR m.udyam_number ILIKE $3)
      ORDER BY lower(p.name), p.id`,
    [db.companyId, q.show, likeTerm(q.search)],
    (r) => r,
  );
export const findSupplier = (db: Db, id: string) => one<SupplierRow>(db, `SELECT ${COLUMNS} ${FROM} AND p.id = $2`, [db.companyId, id]);
/** Every supplier with something recorded. */
export const recorded = (db: Db) => many<SupplierRow>(db, `SELECT ${COLUMNS} ${FROM} AND m.id IS NOT NULL`, [db.companyId]);

export interface BillDateRow {
  id: string;
  type: 'purchase_bill' | 'expense';
  targetId: string;
  acceptedOn: string | null;
}
const BILL_DATES = `SELECT id, target_type AS type, target_id AS "targetId", accepted_on::text AS "acceptedOn" FROM small_supplier_bill_dates WHERE company_id = $1`;
export const billDates = (db: Db) => many<BillDateRow>(db, `${BILL_DATES} AND accepted_on IS NOT NULL`, [db.companyId]);
export const findBillDate = (db: Db, type: string, targetId: string) => one<BillDateRow>(db, `${BILL_DATES} AND target_type = $2 AND target_id = $3`, [db.companyId, type, targetId]);
