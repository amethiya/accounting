/** Percent of a money text, to two places, without floating point on the money itself. */
export function residualOf(cost: string, percent: string): string {
  if (!/^\d+(\.\d{1,2})?$/.test(cost) || !/^\d+(\.\d{1,4})?$/.test(percent)) return '';
  const paise = BigInt(cost.replace('.', '') + '0'.repeat(2 - (cost.split('.')[1]?.length ?? 0)));
  const p = BigInt(percent.replace('.', '') + '0'.repeat(4 - (percent.split('.')[1]?.length ?? 0)));
  const value = (paise * p + 500_000n) / 1_000_000n;
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}
