import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { moneyString } from '../masters/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Short payment (kasar) split, T-4204 D2 (Q-BNK-08 A, Q-FU-02 A). Pure: no I/O, no clock.
 *
 * A settlement amount (a gross figure, tax included) is spread over the lines of a posted invoice
 * or bill in proportion to what is still creditable on each, then turned back into a taxable
 * amount per line at that line's own tax ratio. The credit note (debit note) engine then computes
 * the GST from those taxable amounts exactly as for any adjustment note, so this helper never
 * touches tax amounts itself. Shared by sales (credit note) and purchase (debit note).
 */

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** `settleAmount` of the create-from-document calls: a positive money string. */
export const settleAmountString = moneyString.refine((v) => new D(v).gt(0), VALIDATION_CODES.TOO_SMALL);

/** The prefill outcome returned with the new draft. Strings with 2 decimals. */
export const settlePrefill = z.object({ target: z.string(), total: z.string(), difference: z.string() }).nullable();
export type SettlePrefill = z.infer<typeof settlePrefill>;

export interface SettleSplitLine {
  id: string;
  /** Taxable still creditable on the line (line taxable minus what live notes already took). */
  remainingTaxable: string;
  /** The line's stored taxable amount (the ratio base). */
  taxable: string;
  /** The line's stored tax total: CGST + SGST + IGST + cess. */
  taxTotal: string;
}

export interface SettleSplitShare {
  id: string;
  /** Taxable amount to credit on the line, 2 dp, never above the line's remaining taxable. */
  taxable: string;
  /** The gross (tax included) share the taxable was derived from, 2 dp. */
  gross: string;
}

export interface SettleSplit {
  shares: SettleSplitShare[];
  /** Sum of the remaining gross of every eligible line, 2 dp. */
  remainingGross: string;
}

/** Total remaining creditable gross and the per-line (weight, ratio) of the eligible lines. */
function eligible(lines: SettleSplitLine[]): { line: SettleSplitLine; ratio: Decimal; weight: Decimal }[] {
  const out: { line: SettleSplitLine; ratio: Decimal; weight: Decimal }[] = [];
  for (const line of lines) {
    const remaining = new D(line.remainingTaxable);
    const base = new D(line.taxable);
    if (!remaining.gt(0) || !base.gt(0)) continue;
    const ratio = new D(line.taxTotal).div(base);
    out.push({ line, ratio, weight: remaining.mul(ratio.plus(1)) });
  }
  return out;
}

export function remainingGrossOf(lines: SettleSplitLine[]): string {
  return round2(eligible(lines).reduce((s, e) => s.plus(e.weight), new D(0))).toFixed(2);
}

/**
 * D2: each line's gross share = target x weight / sum(weights), half-up to 2 dp, the rounding
 * remainder going to the heaviest line; taxable = share / (1 + ratio), half-up, capped at the
 * line's remaining taxable; lines with a zero taxable are left out. The caller checks the target
 * against `remainingGross` first (D3).
 */
export function splitGrossAcrossLines(lines: SettleSplitLine[], target: string): SettleSplit {
  const items = eligible(lines);
  const totalWeight = items.reduce((s, e) => s.plus(e.weight), new D(0));
  const remainingGross = round2(totalWeight).toFixed(2);
  if (items.length === 0 || !totalWeight.gt(0)) return { shares: [], remainingGross };

  const goal = new D(target);
  const grosses = items.map((e) => round2(goal.mul(e.weight).div(totalWeight)));
  let heaviest = 0;
  items.forEach((e, i) => {
    if (e.weight.gt(items[heaviest]!.weight)) heaviest = i;
  });
  const residue = goal.minus(grosses.reduce((s, g) => s.plus(g), new D(0)));
  grosses[heaviest] = grosses[heaviest]!.plus(residue);

  const shares: SettleSplitShare[] = [];
  items.forEach((e, i) => {
    const gross = grosses[i]!;
    const taxable = Decimal.min(round2(gross.div(e.ratio.plus(1))), new D(e.line.remainingTaxable));
    if (!taxable.gt(0)) return;
    shares.push({ id: e.line.id, taxable: taxable.toFixed(2), gross: gross.toFixed(2) });
  });
  return { shares, remainingGross };
}

export interface SettleNudgeInput<T> {
  /** The split's taxable amount per line (2 dp strings), in any order. */
  shares: { id: string; taxable: string }[];
  /** The most each line can still take (its remaining taxable). */
  caps: Map<string, string>;
  target: string;
  /** Builds the note from the taxables and reports its total (before round-off) as a 2 dp string. */
  evaluate: (taxables: { id: string; taxable: string }[]) => Promise<{ total: string; result: T }>;
}

/**
 * T-4204 D4: the split rounds per line, so the note's computed total can differ from the target by a
 * paisa or two. Starting from the split, move one of the three largest lines by 0.01 toward the
 * target (up to 3 rounds), keeping the result closest to the target WITHOUT exceeding it. Returns
 * null only when even the starting split exceeds the target and no nudge brings it under.
 */
export async function nudgeToTarget<T>(input: SettleNudgeInput<T>): Promise<{ total: string; result: T } | null> {
  const target = new D(input.target);
  let taxables = input.shares.map((s) => ({ id: s.id, taxable: new D(s.taxable) }));
  const run = (list: { id: string; taxable: Decimal }[]) => input.evaluate(list.map((x) => ({ id: x.id, taxable: x.taxable.toFixed(2) })));

  let current = await run(taxables);
  let best: { total: string; result: T } | null = new D(current.total).lte(target) ? current : null;
  for (let round = 0; round < 3; round++) {
    const total = new D(current.total);
    if (total.eq(target)) break;
    const up = total.lt(target);
    const step = new D(up ? '0.01' : '-0.01');
    const candidates = [...taxables.keys()]
      .sort((a, b) => taxables[b]!.taxable.comparedTo(taxables[a]!.taxable))
      .slice(0, 3)
      .filter((i) => {
        const moved = taxables[i]!.taxable.plus(step);
        return moved.gt(0) && moved.lte(new D(input.caps.get(taxables[i]!.id) ?? '0'));
      });
    let pick: { list: typeof taxables; out: { total: string; result: T } } | null = null;
    for (const i of candidates) {
      const list = taxables.map((x, j) => (j === i ? { ...x, taxable: x.taxable.plus(step) } : x));
      const out = await run(list);
      const t = new D(out.total);
      if (up ? t.gt(target) || t.lte(total) : t.gte(total)) continue; // overshoots, or does not move toward the target
      if (!pick || (up ? t.gt(pick.out.total) : t.lt(pick.out.total))) pick = { list, out };
    }
    if (!pick) break;
    taxables = pick.list;
    current = pick.out;
    if (new D(current.total).lte(target) && (!best || new D(current.total).gt(best.total))) best = current;
  }
  return best;
}
