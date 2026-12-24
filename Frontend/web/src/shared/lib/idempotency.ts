/**
 * A fresh `Idempotency-Key` (T-0805 D6): 8 to 100 characters, unique per attempt. Uses
 * `crypto.randomUUID()` where the browser has it (secure contexts), otherwise builds the same
 * version 4 UUID from `crypto.getRandomValues`. Always a UUID, because some contracts (`clientRef`) insist on one.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
