import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { salesDocStatus, salesDocType, type SalesDocType } from './common.js';
import { quantityString, unitCostString } from '../inventory/kinds.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Packing list: which goods of a sales document are in which box. One row can stand for several identical boxes
 * (`boxFrom` to `boxTo`); every quantity, weight and size is for ONE box of the row.
 */
export const PACKING_DOC_TYPES = ['proforma_invoice', 'sales_invoice', 'delivery_challan'] as const satisfies readonly SalesDocType[];
export const hasPackingList = (type: SalesDocType): boolean => (PACKING_DOC_TYPES as readonly SalesDocType[]).includes(type);

export const PACKAGE_TYPES = ['box', 'carton', 'bag', 'pallet', 'drum', 'bundle'] as const;
export const packageType = z.enum(PACKAGE_TYPES);
export type PackageType = z.infer<typeof packageType>;

const boxNumber = z.number().int().min(1, VALIDATION_CODES.TOO_SMALL).max(99999, VALIDATION_CODES.TOO_LARGE);

export const packingBoxInput = z
  .object({
    boxFrom: boxNumber,
    boxTo: boxNumber,
    packageType,
    lengthCm: quantityString.nullish(),
    widthCm: quantityString.nullish(),
    heightCm: quantityString.nullish(),
    netWeightKg: unitCostString.nullish(),
    grossWeightKg: unitCostString.nullish(),
    marks: z.string().trim().max(200, VALIDATION_CODES.TOO_LONG).nullish(),
    items: z
      .array(z.object({ lineId: z.string().uuid(), quantity: quantityString }).strict())
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(200, VALIDATION_CODES.TOO_MANY),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (b.boxTo < b.boxFrom) ctx.addIssue({ code: 'custom', path: ['boxTo'], message: VALIDATION_CODES.TOO_SMALL });
    if (b.netWeightKg && b.grossWeightKg && new Decimal(b.grossWeightKg).lt(b.netWeightKg)) {
      ctx.addIssue({ code: 'custom', path: ['grossWeightKg'], message: VALIDATION_CODES.TOO_SMALL });
    }
    if (new Set(b.items.map((i) => i.lineId)).size !== b.items.length) ctx.addIssue({ code: 'custom', path: ['items'], message: VALIDATION_CODES.ALREADY_EXISTS });
  });
export type PackingBoxInput = z.infer<typeof packingBoxInput>;

/** Replaces the whole list. `expectedVersion` is 0 when the document has no packing list yet. */
export const putPackingListBody = z
  .object({
    expectedVersion: z.number().int().min(0),
    notes: z.string().trim().max(1000, VALIDATION_CODES.TOO_LONG).nullish(),
    boxes: z.array(packingBoxInput).min(1, VALIDATION_CODES.TOO_FEW).max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type PutPackingListBody = z.infer<typeof putPackingListBody>;

export const packingBoxView = z.object({
  boxFrom: z.number().int(),
  boxTo: z.number().int(),
  packageType,
  lengthCm: z.string().nullable(),
  widthCm: z.string().nullable(),
  heightCm: z.string().nullable(),
  netWeightKg: z.string().nullable(),
  grossWeightKg: z.string().nullable(),
  marks: z.string().nullable(),
  items: z.array(z.object({ lineId: z.string().uuid(), quantity: z.string() })),
});
export type PackingBoxView = z.infer<typeof packingBoxView>;

export const packingLineView = z.object({
  lineId: z.string().uuid(),
  lineNo: z.number().int(),
  itemName: z.string(),
  description: z.string().nullable(),
  unit: z.string(),
  quantity: z.string(),
  packed: z.string(),
  remaining: z.string(),
});
export type PackingLineView = z.infer<typeof packingLineView>;

export const packingTotals = z.object({
  boxes: z.number().int(),
  netWeightKg: z.string(),
  grossWeightKg: z.string(),
  volumeCbm: z.string(),
});
export type PackingTotals = z.infer<typeof packingTotals>;

export const packingListView = z.object({
  document: z.object({
    id: z.string().uuid(),
    docType: salesDocType,
    status: salesDocStatus,
    number: z.string().nullable(),
    date: z.string(),
    customerName: z.string(),
  }),
  /** 0 while nothing has been saved. */
  version: z.number().int(),
  notes: z.string().nullable(),
  /** The goods lines of the document; services are never packed. */
  lines: z.array(packingLineView),
  boxes: z.array(packingBoxView),
  totals: packingTotals,
});
export type PackingListView = z.infer<typeof packingListView>;

type Measured = Pick<PackingBoxView, 'boxFrom' | 'boxTo'> & Partial<Record<'lengthCm' | 'widthCm' | 'heightCm' | 'netWeightKg' | 'grossWeightKg', string | null | undefined>>;

/** How many boxes a row stands for. */
export const boxCount = (b: Pick<PackingBoxView, 'boxFrom' | 'boxTo'>): number => Math.max(0, b.boxTo - b.boxFrom + 1);

/** The one place the totals are added up: the server and the editing screen both use it. */
export function packingTotalsOf(boxes: Measured[]): PackingTotals {
  let count = 0;
  let net = new Decimal(0);
  let gross = new Decimal(0);
  let volume = new Decimal(0);
  for (const b of boxes) {
    const n = boxCount(b);
    count += n;
    net = net.plus(new Decimal(b.netWeightKg || 0).times(n));
    gross = gross.plus(new Decimal(b.grossWeightKg || 0).times(n));
    if (b.lengthCm && b.widthCm && b.heightCm) volume = volume.plus(new Decimal(b.lengthCm).times(b.widthCm).times(b.heightCm).times(n).div(1_000_000));
  }
  return { boxes: count, netWeightKg: net.toFixed(3), grossWeightKg: gross.toFixed(3), volumeCbm: volume.toFixed(3) };
}

/** Quantity packed per document line, over every box. */
export function packedByLine(boxes: Array<Pick<PackingBoxView, 'boxFrom' | 'boxTo' | 'items'>>): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const b of boxes) {
    for (const i of b.items) out.set(i.lineId, (out.get(i.lineId) ?? new Decimal(0)).plus(new Decimal(i.quantity || 0).times(boxCount(b))));
  }
  return out;
}

/** The first box number used by two rows, or null. */
export function overlappingBox(boxes: Array<Pick<PackingBoxView, 'boxFrom' | 'boxTo'>>): number | null {
  const sorted = [...boxes].sort((a, b) => a.boxFrom - b.boxFrom);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i]!.boxFrom <= sorted[i - 1]!.boxTo) return sorted[i]!.boxFrom;
  }
  return null;
}
