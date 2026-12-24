import { createHash } from 'node:crypto';

/** A bank account number (12 digits) that is always the same for the same text, so each test row gets its own. */
export function accountNumberFor(text: string): string {
  return (BigInt(`0x${createHash('sha256').update(text).digest('hex').slice(0, 14)}`) % 10n ** 12n).toString().padStart(12, '0');
}
