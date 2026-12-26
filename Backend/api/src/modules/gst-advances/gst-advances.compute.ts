import { computeSalesTax } from '@books/shared';
import { Decimal } from 'decimal.js';

/** T-6704: the tax inside an advance. Pure arithmetic on decimal strings. */
export const ADVANCE_HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;
export type AdvanceHead = (typeof ADVANCE_HEADS)[number];
export type AdvanceAmounts = Record<'gross' | 'taxable' | AdvanceHead, string>;

const KEYS = ['taxable', ...ADVANCE_HEADS] as const;
const fixed = (d: Decimal): string => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

export const zeroAmounts = (): AdvanceAmounts => ({ gross: '0.00', taxable: '0.00', igst: '0.00', cgst: '0.00', sgst: '0.00', cess: '0.00' });
export const taxOf = (a: Pick<AdvanceAmounts, AdvanceHead>): string => fixed(ADVANCE_HEADS.reduce((s, h) => s.plus(a[h]), new Decimal(0)));

export function addAmounts(a: AdvanceAmounts, b: AdvanceAmounts, sign: 1 | -1 = 1): AdvanceAmounts {
  const add = (k: keyof AdvanceAmounts): string => fixed(new Decimal(a[k]).plus(new Decimal(b[k]).times(sign)));
  return { gross: add('gross'), taxable: add('taxable'), igst: add('igst'), cgst: add('cgst'), sgst: add('sgst'), cess: add('cess') };
}

/** The money received already contains the tax, so it is worked out backwards, exactly as a tax-inclusive price is. */
export function splitAdvance(input: { gross: string; taxRate: string; cessRate: string; supplierStateCode: string; placeOfSupply: string }): AdvanceAmounts & { regime: 'intra' | 'inter' } {
  const { regime, lines } = computeSalesTax(
    { supplierStateCode: input.supplierStateCode, placeOfSupply: input.placeOfSupply, pricesIncludeTax: true, roundOff: false },
    [{ kind: 'quantity', quantity: '1', rate: input.gross, taxRate: input.taxRate, cessRate: input.cessRate }],
  );
  const l = lines[0]!;
  return { regime, gross: fixed(new Decimal(input.gross)), taxable: l.taxableAmount, igst: l.igstAmount, cgst: l.cgstAmount, sgst: l.sgstAmount, cess: l.cessAmount };
}

/** The share of an advance one invoice takes. The invoice that finishes it takes whatever is left, so nothing stays behind by a paisa. */
export function shareOf(advance: AdvanceAmounts, left: AdvanceAmounts, gross: string): AdvanceAmounts {
  const part = new Decimal(gross);
  if (part.gte(left.gross)) return { ...left };
  const out = { gross: fixed(part) } as AdvanceAmounts;
  for (const k of KEYS) out[k] = fixed(Decimal.min(left[k], new Decimal(advance[k]).times(part).div(advance.gross).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)));
  return out;
}
