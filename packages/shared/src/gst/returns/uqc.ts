import { z } from 'zod';

/** T-1901 D5 (Q-GST-02 A / Q-GST-21 A): GST unit quantity codes and the free-text unit -> UQC resolution. */
export const GST_UQC_FALLBACK = 'OTH';

/** Built-in aliases for the units businesses actually type. Keys are upper-cased, trimmed. */
export const GST_UQC_ALIASES: Readonly<Record<string, string>> = {
  KG: 'KGS',
  KGS: 'KGS',
  KILO: 'KGS',
  PC: 'PCS',
  PCS: 'PCS',
  PIECE: 'PCS',
  NO: 'NOS',
  NOS: 'NOS',
  NUMBER: 'NOS',
  LTR: 'LTR',
  L: 'LTR',
  LITRE: 'LTR',
  MTR: 'MTR',
  M: 'MTR',
  METRE: 'MTR',
  BOX: 'BOX',
  DOZEN: 'DOZ',
  DOZ: 'DOZ',
  SET: 'SET',
  PAIR: 'PRS',
  PRS: 'PRS',
  GM: 'GMS',
  GMS: 'GMS',
  GRAM: 'GMS',
  TON: 'TON',
  TONNE: 'TON',
  HRS: 'OTH',
  HOUR: 'OTH',
};

const normUnit = (unit: string): string => unit.trim().toUpperCase();

export function resolveUqcFromAliases(unit: string): string | null {
  return GST_UQC_ALIASES[normUnit(unit)] ?? null;
}

export type GstUqcSource = 'mapping' | 'code' | 'alias' | 'fallback';

/**
 * Resolution order: explicit company mapping, then the unit is itself a UQC code, then the alias list, then `OTH`.
 * Pure: the caller supplies the company's mappings and the set of known UQC codes.
 */
export function resolveUqc(
  unit: string,
  mappings: ReadonlyMap<string, string>,
  codes: ReadonlySet<string>,
): { uqc: string; source: GstUqcSource } {
  const u = normUnit(unit);
  const mapped = mappings.get(u);
  if (mapped !== undefined) return { uqc: mapped, source: 'mapping' };
  if (codes.has(u)) return { uqc: u, source: 'code' };
  const alias = GST_UQC_ALIASES[u];
  if (alias !== undefined) return { uqc: alias, source: 'alias' };
  return { uqc: GST_UQC_FALLBACK, source: 'fallback' };
}

export const gstUqcCode = z.object({ code: z.string(), description: z.string(), kind: z.enum(['quantity', 'other']) });
export type GstUqcCode = z.infer<typeof gstUqcCode>;
export const gstUqcCodesResponse = z.object({ items: z.array(gstUqcCode) });

export const gstUnitMappingRow = z.object({
  unit: z.string(),
  itemCount: z.number().int(),
  /** The company's explicit mapping, if any. */
  uqc: z.string().nullable(),
  /** What the unit resolves to with no mapping. */
  suggestedUqc: z.string(),
  effectiveUqc: z.string(),
  source: z.enum(['mapping', 'code', 'alias', 'fallback']),
});
export type GstUnitMappingRow = z.infer<typeof gstUnitMappingRow>;
export const gstUnitMappingsResponse = z.object({ items: z.array(gstUnitMappingRow) });

export const setUnitMappingsBody = z.object({
  items: z
    .array(
      z.object({
        unit: z
          .string()
          .trim()
          .min(1)
          .max(12)
          .transform((v) => v.toUpperCase()),
        uqc: z.string().trim().toUpperCase().min(2).max(3).nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export type SetUnitMappingsBody = z.infer<typeof setUnitMappingsBody>;
