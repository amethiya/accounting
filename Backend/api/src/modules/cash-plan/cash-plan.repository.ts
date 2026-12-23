import type { CashPlanSettingsView } from '@books/shared';

import type { PlannedItem } from './cash-plan.compute.js';
import { many, one, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

export interface ItemRow extends PlannedItem {
  id: string;
  name: string;
  version: number;
}
const ITEM = `SELECT id, name, direction, amount::text AS amount, repeat, starts_on::text AS "startsOn", ends_on::text AS "endsOn", version FROM cash_plan_items WHERE company_id = $1 AND removed_at IS NULL`;
export const listItems = (db: Db) => many<ItemRow>(db, `${ITEM} ORDER BY lower(name), id`, [db.companyId]);
export const findItem = (db: Db, id: string) => one<ItemRow>(db, `${ITEM} AND id = $2`, [db.companyId, id]);

export const findSettings = (db: Db) =>
  one<CashPlanSettingsView & { id: string }>(
    db,
    `SELECT id, min_balance::text AS "minBalance", customer_delay_days AS "customerDelayDays", warn, version FROM cash_plan_settings WHERE company_id = $1`,
    [db.companyId],
  );
