import type { LateInterestSide, LateInterestTerm } from '@books/shared';

import { many, type ModuleCtx } from '../../common/module-kit.js';

type Db = Pick<ModuleCtx, 'client' | 'companyId'>;
type TermRow = Omit<LateInterestTerm, 'partyName'>;

/** Terms in force. A removed one stays in the table with its day. */
export const listTerms = (db: Db, side?: LateInterestSide) =>
  many<TermRow>(
    db,
    `SELECT id, side, party_id AS "partyId", annual_rate::text AS "annualRate", free_days AS "freeDays", version
       FROM late_interest_terms WHERE company_id = $1 AND removed_at IS NULL AND ($2::text IS NULL OR side = $2) ORDER BY created_at, id`,
    [db.companyId, side ?? null],
  );
