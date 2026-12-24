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

/**
 * Keys for saving a new document. The same content keeps its key until it is saved, so pressing Save again after the
 * internet dropped gives back the document the server already made instead of a second one. Changed content gets a new key.
 */
export function attemptKeys(): { keyFor: (body: unknown) => string; saved: () => void } {
  let last: { body: string; key: string } | null = null;
  return {
    keyFor(body) {
      const serialised = JSON.stringify(body);
      if (last?.body !== serialised) last = { body: serialised, key: newIdempotencyKey() };
      return last.key;
    },
    saved() {
      last = null;
    },
  };
}
