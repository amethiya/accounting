import type { UsageArea } from '@books/shared';
import type { Pool } from 'pg';

import type { TenancyContext } from '../../common/context.js';

/**
 * M46: counts which parts of the app people use (`usage_daily`). Counters are kept in memory and written in one statement
 * every half minute, so a request never waits for them. A crash loses at most that half minute; these are statistics, not
 * books. Nothing about the content of a request is kept, only the part of the app and how it ended.
 */
export const FLUSH_EVERY_MS = 30_000;
/** A request slower than this counts as slow. */
export const SLOW_MS = 3_000;
/** Counts older than this are removed, once a day. */
const KEEP_DAYS = 400;

const COUNTERS = ['opens', 'changes', 'corrections', 'planBlocks', 'failures', 'slow'] as const;
type Counters = Record<(typeof COUNTERS)[number], number>;

interface Entry extends Counters {
  day: string;
  userId: string;
  audience: 'accountant' | 'business';
  caFirmId: string | null;
  partnerId: string | null;
  area: UsageArea;
}

/** Who the person was working as, or null for the platform's own staff, whose visits say nothing about customers. */
export function workplaceOf(tenancy: TenancyContext): Pick<Entry, 'audience' | 'caFirmId' | 'partnerId'> | null {
  const scope = tenancy.via ?? { scopeType: tenancy.scopeType, scopeId: tenancy.scopeId };
  if (scope.scopeId === null) return null;
  if (scope.scopeType === 'ca_firm') return { audience: 'accountant', caFirmId: scope.scopeId, partnerId: null };
  if (scope.scopeType === 'partner') return { audience: 'accountant', caFirmId: null, partnerId: scope.scopeId };
  if (scope.scopeType === 'company') return { audience: 'business', caFirmId: null, partnerId: null };
  return null;
}

/** How one finished request counts. A refusal for permissions or a missing record is nobody's fault and counts as nothing. */
export function countersFor(r: { method: string; status: number; reason: string | null; ms: number }): Counters {
  const reading = r.method === 'GET' || r.method === 'HEAD';
  const ok = r.status < 400;
  const planBlock = r.reason !== null && /^(PLAN_|SUBSCRIPTION_READ_ONLY)/.test(r.reason);
  return {
    opens: ok && reading ? 1 : 0,
    changes: ok && !reading ? 1 : 0,
    corrections: !reading && !planBlock && [400, 409, 422].includes(r.status) ? 1 : 0,
    planBlocks: planBlock ? 1 : 0,
    failures: r.status >= 500 ? 1 : 0,
    slow: ok && r.ms > SLOW_MS ? 1 : 0,
  };
}

const istDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

export class UsageRecorder {
  private entries = new Map<string, Entry>();
  private prunedOn = '';

  constructor(private readonly pool: Pool) {}

  add(who: { userId: string; tenancy: TenancyContext }, area: UsageArea, counters: Counters, at: Date = new Date()): void {
    const place = workplaceOf(who.tenancy);
    if (!place || COUNTERS.every((c) => counters[c] === 0)) return;
    const day = istDay.format(at);
    const key = [day, who.userId, place.audience, place.caFirmId, place.partnerId, area].join('|');
    const entry = this.entries.get(key) ?? { day, userId: who.userId, ...place, area, opens: 0, changes: 0, corrections: 0, planBlocks: 0, failures: 0, slow: 0 };
    for (const c of COUNTERS) entry[c] += counters[c];
    this.entries.set(key, entry);
  }

  get pending(): number {
    return this.entries.size;
  }

  /** Writes what was counted so far. On a failure the counts are dropped rather than piled up. */
  async flush(): Promise<void> {
    if (this.entries.size === 0) return;
    const rows = [...this.entries.values()];
    this.entries = new Map();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.scope_type', 'platform', true)");
      // Joined to users and the firm or partner, so one deleted in the meantime does not fail the whole batch.
      await client.query(
        `INSERT INTO usage_daily AS u (day, user_id, audience, ca_firm_id, partner_id, area, opens, changes, corrections, plan_blocks, failures, slow)
         SELECT r.day, r."userId", r.audience, r."caFirmId", r."partnerId", r.area, r.opens, r.changes, r.corrections, r."planBlocks", r.failures, r.slow
           FROM jsonb_to_recordset($1::jsonb) AS r(day date, "userId" uuid, audience text, "caFirmId" uuid, "partnerId" uuid, area text,
                opens int, changes int, corrections int, "planBlocks" int, failures int, slow int)
           JOIN users x ON x.id = r."userId"
          WHERE (r."caFirmId" IS NULL OR EXISTS (SELECT 1 FROM ca_firms f WHERE f.id = r."caFirmId"))
            AND (r."partnerId" IS NULL OR EXISTS (SELECT 1 FROM partners p WHERE p.id = r."partnerId"))
          ORDER BY r."userId", r.day, r.area
         ON CONFLICT ON CONSTRAINT usage_daily_key DO UPDATE SET
           opens = u.opens + EXCLUDED.opens, changes = u.changes + EXCLUDED.changes, corrections = u.corrections + EXCLUDED.corrections,
           plan_blocks = u.plan_blocks + EXCLUDED.plan_blocks, failures = u.failures + EXCLUDED.failures, slow = u.slow + EXCLUDED.slow`,
        [JSON.stringify(rows)],
      );
      const today = istDay.format(new Date());
      if (this.prunedOn !== today) {
        await client.query(`DELETE FROM usage_daily WHERE day < $1::date - ${KEEP_DAYS}`, [today]);
        this.prunedOn = today;
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
}
