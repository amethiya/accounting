import type { TradingAccountView, TradingItemQuery, TradingItemView } from '@books/shared';

import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Trading account data access. Every query filters `company_id`. Item names are read for display only. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

const ACCOUNTS = `SELECT a.id, a.name, a.status, a.version,
    (SELECT count(*)::int FROM trading_account_items i WHERE i.company_id = a.company_id AND i.account_id = a.id) AS "itemCount",
    (SELECT count(*)::int FROM trading_account_ledgers l WHERE l.company_id = a.company_id AND l.account_id = a.id) AS "ledgerCount"
  FROM trading_accounts a WHERE a.company_id = $1`;

export const listAccounts = (db: Db) => many<TradingAccountView>(db, `${ACCOUNTS} ORDER BY lower(a.name)`, [db.companyId]);
export const findAccount = (db: Db, id: string) => one<TradingAccountView>(db, `${ACCOUNTS} AND a.id = $2`, [db.companyId, id]);

export const listItems = (db: Db, q: TradingItemQuery) =>
  pageQuery<TradingItemView, TradingItemView>(
    db,
    q,
    `SELECT i.id, i.name, i.code, i.item_type AS "itemType", CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object('id', a.id, 'name', a.name) END AS account, count(*) OVER ()::text AS total_rows
       FROM items i
       LEFT JOIN trading_account_items t ON t.company_id = i.company_id AND t.item_id = i.id
       LEFT JOIN trading_accounts a ON a.company_id = i.company_id AND a.id = t.account_id
      WHERE i.company_id = $1 AND (i.status = 'active' OR a.id IS NOT NULL) AND ($2::text IS NULL OR i.name ILIKE $2 OR i.code ILIKE $2)
        AND ($3::text IS NULL OR ($3 = 'none' AND a.id IS NULL) OR a.id::text = $3)
      ORDER BY lower(i.name), i.id`,
    [db.companyId, likeTerm(q.search), q.account ?? null],
    ({ id, name, code, itemType, account }) => ({ id, name, code, itemType, account }),
  );

export interface Assignment {
  id: string;
  accountId: string;
}
export const itemAssignments = (db: Db) => many<Assignment>(db, `SELECT item_id AS id, account_id AS "accountId" FROM trading_account_items WHERE company_id = $1 AND account_id IS NOT NULL`, [db.companyId]);
export const ledgerAssignments = (db: Db) =>
  many<Assignment>(db, `SELECT ledger_id AS id, account_id AS "accountId" FROM trading_account_ledgers WHERE company_id = $1 AND account_id IS NOT NULL`, [db.companyId]);

/** One row for each item or ledger, moved from line to line; a row with no line is kept instead of deleted. */
export async function assign(db: Db, what: 'item' | 'ledger', ids: string[], accountId: string | null, userId: string | null): Promise<number> {
  const table = what === 'item' ? 'trading_account_items' : 'trading_account_ledgers';
  const column = `${what}_id`;
  const { rowCount } = await db.client.query(
    `INSERT INTO ${table} (company_id, ${column}, account_id, created_by, updated_by)
     SELECT $1, x, $3, $4, $4 FROM unnest($2::uuid[]) x
     ON CONFLICT (company_id, ${column}) DO UPDATE SET account_id = EXCLUDED.account_id, updated_by = EXCLUDED.updated_by, updated_at = now(), version = ${table}.version + 1`,
    [db.companyId, ids, accountId, userId],
  );
  return rowCount ?? 0;
}
