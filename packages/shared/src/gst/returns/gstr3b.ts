import { z } from 'zod';

import { readinessCheckSummary } from './readiness.js';
import { gstItcBasis } from './settings.js';

/**
 * T-1907: the GSTR-3B working contract (tables 3.1, 3.2, 4, 5, 6.1, the not-claimed panel and the books check). Every money value
 * is a decimal string.
 */
const money = z.string();
export const gstr3bHeads = z.object({ igst: money, cgst: money, sgst: money, cess: money });
export type Gstr3bHeads = z.infer<typeof gstr3bHeads>;

const taxableHeads = gstr3bHeads.extend({ taxable: money });

export const GSTR3B_HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;
export const gstr3bHead = z.enum(GSTR3B_HEADS);

export const gstr3bQuery = z.object({ period: z.string().trim().min(1).max(10) });
export type Gstr3bQuery = z.infer<typeof gstr3bQuery>;

/** `format` and `confirmed` stay plain strings so a missing confirmation or unknown format gets its own GST reason (422). */
export const gstr3bExportQuery = z.object({
  period: z.string().trim().min(1).max(10),
  format: z.string().trim().min(1).max(30),
  confirmed: z.string().max(10).optional(),
});
export type Gstr3bExportQuery = z.infer<typeof gstr3bExportQuery>;
export const GSTR3B_EXPORT_FORMATS = ['xlsx'] as const;
export const isGstr3bExportFormat = (v: string): v is (typeof GSTR3B_EXPORT_FORMATS)[number] => (GSTR3B_EXPORT_FORMATS as readonly string[]).includes(v);

export const gstr3bNotClaimed = z.object({
  documentCount: z.number().int(),
  heads: gstr3bHeads,
  reason: z.enum(['not_in_2b', 'past_deadline']),
});

export const gstr3bBooksCheckRow = z.object({
  line: z.enum(['output', 'input', 'rcm']),
  head: gstr3bHead,
  working: money,
  ledgers: money,
  /** working minus ledgers. */
  difference: money,
});
export type Gstr3bBooksCheckRow = z.infer<typeof gstr3bBooksCheckRow>;

export const gstr3bView = z.object({
  period: z.string(),
  range: z.object({ from: z.string(), to: z.string() }),
  company: z.object({ gstin: z.string(), legalName: z.string(), stateCode: z.string() }),
  basis: gstItcBasis,
  /** True when the setting is `matched_2b` but a month of the period has no 2B uploaded, so books figures were used for it. */
  basisFallback: z.boolean(),
  t31: z.object({
    a: taxableHeads,
    b: z.object({ taxable: money, igst: money, cess: money }),
    c: z.object({ taxable: money }),
    d: taxableHeads,
    e: z.object({ taxable: money }),
  }),
  t311: z.object({ taxable: money, igst: money, cgst: money, sgst: money, cess: money }),
  t32: z.array(z.object({ placeOfSupply: z.string(), taxable: money, igst: money })),
  t4: z.object({
    a1: gstr3bHeads,
    a2: gstr3bHeads,
    a3: gstr3bHeads,
    a4: gstr3bHeads,
    a5: gstr3bHeads,
    b1: gstr3bHeads,
    b2: gstr3bHeads,
    c: gstr3bHeads,
    d1: gstr3bHeads,
    d2: gstr3bHeads,
  }),
  t5: z.object({
    exemptNil: z.object({ inter: money, intra: money }),
    nonGst: z.object({ inter: money, intra: money }),
  }),
  t51: z.object({ interest: gstr3bHeads, lateFee: z.object({ cgst: money, sgst: money }) }),
  t61: z.object({
    liability: z.object({ other: gstr3bHeads, rcm: gstr3bHeads }),
    credit: gstr3bHeads,
    utilisation: z.array(z.object({ from: gstr3bHead, to: gstr3bHead, amount: money })),
    cashPayable: z.object({ other: gstr3bHeads, rcm: gstr3bHeads, total: money }),
    creditCarriedForward: gstr3bHeads,
  }),
  notClaimed: z.array(gstr3bNotClaimed),
  booksCheck: z.array(gstr3bBooksCheckRow),
  checks: z.array(readinessCheckSummary),
  generatedAt: z.string(),
});
export type Gstr3bView = z.infer<typeof gstr3bView>;
