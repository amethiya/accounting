import type { ReportKey } from '@books/shared';
import { REPORT_KEYS } from '@books/shared';
import type { z } from 'zod';

import type { ReportDefinition } from './reports.types.js';

/**
 * T-1701 D2 - the report registry. `defineReport` keeps the params/run types tied together; `registerReport`
 * throws on a duplicate key at module load. Each later ticket adds a `reports.<group>.definitions.ts` file and
 * one import line in `reports.definitions.ts` (not here: a definition file imports this one, so importing them
 * from here would be a cycle).
 */
const definitions = new Map<ReportKey, ReportDefinition>();

export function defineReport<S extends z.ZodTypeAny, R>(def: ReportDefinition<S, R>): ReportDefinition<S, R> {
  return def;
}

export function registerReport<S extends z.ZodTypeAny, R>(def: ReportDefinition<S, R>): void {
  if (definitions.has(def.key)) throw new Error(`Report "${def.key}" is registered twice.`);
  definitions.set(def.key, def as unknown as ReportDefinition);
}

export function getReport(key: ReportKey): ReportDefinition | undefined {
  return definitions.get(key);
}

/** Registered definitions in catalogue (D4) order. */
export function listReports(): ReportDefinition[] {
  return REPORT_KEYS.flatMap((k) => {
    const d = definitions.get(k);
    return d ? [d] : [];
  });
}
