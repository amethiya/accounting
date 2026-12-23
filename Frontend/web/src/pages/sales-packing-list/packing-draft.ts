import { boxCount, packedByLine, packingTotalsOf } from '@books/shared';
import type { PackageType, PackingBoxView, PackingListView, PutPackingListBody } from '@books/shared';

import { compareMoney, normalizeDecimalInput, subMoney } from '../../shared/lib/money.js';

/** One row of the editor: boxes that are packed the same way. Everything is held as typed. */
export interface BoxDraft {
  boxFrom: string;
  boxTo: string;
  packageType: PackageType;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  netWeightKg: string;
  grossWeightKg: string;
  marks: string;
  items: Array<{ lineId: string; quantity: string }>;
}

const MEASURES = ['lengthCm', 'widthCm', 'heightCm', 'netWeightKg', 'grossWeightKg'] as const;
const trimZeros = (v: string): string => (v.includes('.') ? v.replace(/0+$/, '').replace(/\.$/, '') : v);

export const toDrafts = (boxes: PackingBoxView[]): BoxDraft[] =>
  boxes.map((b) => ({
    boxFrom: String(b.boxFrom),
    boxTo: String(b.boxTo),
    packageType: b.packageType,
    ...(Object.fromEntries(MEASURES.map((k) => [k, trimZeros(b[k] ?? '')])) as Record<(typeof MEASURES)[number], string>),
    marks: b.marks ?? '',
    items: b.items.map((i) => ({ lineId: i.lineId, quantity: trimZeros(i.quantity) })),
  }));

const whole = (v: string): number => (/^\d{1,5}$/.test(v) ? Number(v) : 0);
const decimal = (v: string): string => {
  const n = normalizeDecimalInput(v, 4);
  return n === null || n.startsWith('-') ? '0' : n;
};
const rangeOf = (b: BoxDraft) => ({ boxFrom: whole(b.boxFrom), boxTo: whole(b.boxTo) });

/** The next free box number, for a new row. */
export const nextBoxNumber = (boxes: BoxDraft[]): string => String(Math.max(0, ...boxes.map((b) => whole(b.boxTo))) + 1);

export const newBox = (boxes: BoxDraft[], items: BoxDraft['items']): BoxDraft => {
  const n = nextBoxNumber(boxes);
  return { boxFrom: n, boxTo: n, packageType: boxes.at(-1)?.packageType ?? 'carton', lengthCm: '', widthCm: '', heightCm: '', netWeightKg: '', grossWeightKg: '', marks: '', items };
};

export const countOf = (b: BoxDraft): number => (whole(b.boxFrom) > 0 ? boxCount(rangeOf(b)) : 0);

/** The same sums the server prints, over what has been typed so far. */
export const totalsOf = (boxes: BoxDraft[]) =>
  packingTotalsOf(boxes.map((b) => ({ ...rangeOf(b), ...(Object.fromEntries(MEASURES.map((k) => [k, decimal(b[k])])) as Record<(typeof MEASURES)[number], string>) })));

export interface LineProgress {
  lineId: string;
  label: string;
  unit: string;
  quantity: string;
  packed: string;
  /** Below zero when more is packed than the document has. */
  remaining: string;
  state: 'open' | 'done' | 'over';
}

export function progressOf(lines: PackingListView['lines'], boxes: BoxDraft[]): LineProgress[] {
  const packed = packedByLine(boxes.map((b) => ({ ...rangeOf(b), items: b.items.map((i) => ({ lineId: i.lineId, quantity: decimal(i.quantity) })) })));
  return lines.map((l) => {
    const done = packed.get(l.lineId)?.toString() ?? '0';
    const side = compareMoney(done, l.quantity);
    return {
      lineId: l.lineId,
      label: `${l.lineNo}. ${l.itemName}`,
      unit: l.unit,
      quantity: l.quantity,
      packed: done,
      remaining: trimZeros(subMoney(l.quantity, done)),
      state: side === 1 ? 'over' : side === 0 ? 'done' : 'open',
    };
  });
}

/** The request as typed; the shared schema checks it before it is sent. */
export function toBody(boxes: BoxDraft[], notes: string, expectedVersion: number): unknown {
  return {
    expectedVersion,
    notes: notes.trim() || null,
    boxes: boxes.map((b) => ({
      boxFrom: whole(b.boxFrom),
      boxTo: whole(b.boxTo),
      packageType: b.packageType,
      ...Object.fromEntries(MEASURES.map((k) => [k, b[k].trim() || null])),
      marks: b.marks.trim() || null,
      items: b.items.map((i) => ({ lineId: i.lineId, quantity: i.quantity.trim() })),
    })),
  } satisfies Record<keyof PutPackingListBody, unknown>;
}
