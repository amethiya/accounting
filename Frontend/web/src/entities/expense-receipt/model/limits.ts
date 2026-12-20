/** Receipt file rules the client checks before uploading (T-1512 D1); the server's 413/415 are still handled. */
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const RECEIPT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const ACCEPTED_TYPES = new Set(RECEIPT_ACCEPT.split(','));
const HEIC = /\.(heic|heif)$/i;

export type ReceiptFileProblem = 'TOO_LARGE' | 'HEIC' | 'TYPE';

/** Null when the file can be uploaded. HEIC gets its own word: iPhones produce it by default (Q-EXP-15 A). */
export function checkReceiptFile(file: Pick<File, 'name' | 'size' | 'type'>): ReceiptFileProblem | null {
  if (file.type === 'image/heic' || file.type === 'image/heif' || HEIC.test(file.name)) return 'HEIC';
  if (!ACCEPTED_TYPES.has(file.type)) return 'TYPE';
  if (file.size > RECEIPT_MAX_BYTES) return 'TOO_LARGE';
  return null;
}

/** A receipt is still being read while queued or processing. */
export const isReceiptBusy = (status: string): boolean => status === 'queued' || status === 'processing';

/** Polling cadence and cut-off (T-1512 D3). */
export const RECEIPT_POLL_MS = 1500;
export const RECEIPT_POLL_MAX_MS = 2 * 60 * 1000;

/** Mirrors the API's RECEIPT_LOW_CONFIDENCE: a read value scoring below this is shown muted in lists. Display only. */
export const RECEIPT_LOW_CONFIDENCE_SHOWN = 0.8;
