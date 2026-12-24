/**
 * Formats a decimal amount STRING as Indian-grouped rupees, e.g.
 * "1250.00" -> "₹1,250.00" and "12345678.90" -> "₹1,23,45,678.90".
 *
 * Money must never touch a JS `number` (HANDOFF §6.1, §9). A float cannot
 * represent paise exactly and large amounts can exceed Number.MAX_SAFE_INTEGER,
 * so this function never calls `Number()` or `parseFloat()` — grouping is done
 * directly on the string's digits.
 */
export function formatMoney(amount: string): string {
  if (typeof amount !== 'string') {
    throw new TypeError('formatMoney() expects a decimal string, never a number.');
  }
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) {
    throw new Error(`"${amount}" is not a valid decimal amount string.`);
  }
  const [, sign, integerPart, fractionPart] = match;
  const paddedFraction = `${fractionPart ?? ''}00`.slice(0, 2);
  return `${sign ?? ''}₹${groupIndian(integerPart ?? '0')}.${paddedFraction}`;
}

/** Groups digits Indian-style: last 3 together, then pairs of 2 leftward — "12345678" -> "1,23,45,678". */
function groupIndian(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) {
    groups.unshift(rest);
  }
  return `${groups.join(',')},${last3}`;
}
