/**
 * A fresh `Idempotency-Key` (T-0805 D6): 8 to 100 characters, unique per attempt. Uses
 * `crypto.randomUUID()` where the browser has it (secure contexts), otherwise 128 random bits
 * from `crypto.getRandomValues`.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
