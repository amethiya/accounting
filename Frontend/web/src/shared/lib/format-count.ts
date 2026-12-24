/** Indian digit grouping for a plain count (not money): `1204` -> `"1,204"`, `123456` -> `"1,23,456"`. */
export function formatCount(count: number): string {
  return count.toLocaleString('en-IN');
}
