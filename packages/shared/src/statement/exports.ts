import { z } from 'zod';

import { isoDate } from '../parser-contract.js';
import { statementSide } from './common.js';

/** T-0404 — party-ledger export request shapes (M2-D17). */

export const statementExportFormat = z.enum(['xlsx', 'csv']);
export type StatementExportFormat = z.infer<typeof statementExportFormat>;

/** `?hasX=false` must mean false, which `z.coerce.boolean()` would get wrong. */
const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

/**
 * `dateFrom`/`dateTo` are inclusive; `dateFrom > dateTo` is a 400 on both
 * fields (checked by the service). `side` absent = both sides.
 */
export const statementExportQuery = z
  .object({
    format: statementExportFormat,
    dateFrom: isoDate.optional(),
    dateTo: isoDate.optional(),
    side: statementSide.optional(),
    bankAccountId: z.string().uuid().optional(),
  })
  .strict();
export type StatementExportQuery = z.infer<typeof statementExportQuery>;

/** All-parties export: the same filters, plus "only parties linked / not linked to Masters". */
export const statementExportAllQuery = z
  .object({
    format: statementExportFormat,
    dateFrom: isoDate.optional(),
    dateTo: isoDate.optional(),
    side: statementSide.optional(),
    bankAccountId: z.string().uuid().optional(),
    linked: queryBoolean.optional(),
  })
  .strict();
export type StatementExportAllQuery = z.infer<typeof statementExportAllQuery>;
