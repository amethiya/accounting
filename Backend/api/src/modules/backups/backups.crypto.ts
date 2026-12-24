import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * The encrypted backup file (T-2105): a header, then numbered AES-256-GCM chunks. Each chunk is authenticated with its number
 * and whether it is the last one, so a changed, reordered, repeated or cut-short file is refused instead of half restored.
 *
 *   header  "BKSBKP1\n" | 16 bytes salt | 7 bytes nonce prefix
 *   chunk   4 bytes length (top bit set on the last chunk) | ciphertext | 16 bytes tag
 *   nonce   prefix | 4 bytes chunk number | 1 byte last flag
 */
const MAGIC = Buffer.from('BKSBKP1\n', 'latin1');
const SALT = 16;
const PREFIX = 7;
const TAG = 16;
const HEADER = MAGIC.length + SALT + PREFIX;
const CHUNK = 1024 * 1024;
const LAST = 0x80000000;

const deriveKey = promisify<string, Buffer, number, object, Buffer>(scrypt);
/** The passphrase is a long random secret, so this cost is a second line of defence. */
const keyFrom = (passphrase: string, salt: Buffer): Promise<Buffer> => deriveKey(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export class BackupFileError extends Error {
  constructor(public readonly problem: 'not_a_backup' | 'wrong_key_or_damaged' | 'cut_short') {
    super({ not_a_backup: 'This is not a backup file.', wrong_key_or_damaged: 'The key is wrong or the backup file is damaged.', cut_short: 'The backup file is cut short.' }[problem]);
    this.name = 'BackupFileError';
  }
}

function nonce(prefix: Buffer, index: number, last: boolean): Buffer {
  const n = Buffer.alloc(12);
  prefix.copy(n);
  n.writeUInt32BE(index, PREFIX);
  n[11] = last ? 1 : 0;
  return n;
}

export async function* encrypt(source: AsyncIterable<Buffer>, passphrase: string): AsyncGenerator<Buffer> {
  const salt = randomBytes(SALT);
  const prefix = randomBytes(PREFIX);
  const key = await keyFrom(passphrase, salt);
  const header = Buffer.concat([MAGIC, salt, prefix]);
  yield header;

  let index = 0;
  const seal = (plain: Buffer, last: boolean): Buffer => {
    const cipher = createCipheriv('aes-256-gcm', key, nonce(prefix, index, last));
    cipher.setAAD(header);
    index += 1;
    const length = Buffer.alloc(4);
    length.writeUInt32BE((plain.length | (last ? LAST : 0)) >>> 0);
    return Buffer.concat([length, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  };

  let parts: Buffer[] = [];
  let held = 0;
  for await (const piece of source) {
    parts.push(piece);
    held += piece.length;
    if (held <= CHUNK) continue;
    let all = Buffer.concat(parts);
    // Something always stays behind, so the last chunk is known when it is written.
    while (all.length > CHUNK) {
      yield seal(all.subarray(0, CHUNK), false);
      all = all.subarray(CHUNK);
    }
    parts = [all];
    held = all.length;
  }
  yield seal(Buffer.concat(parts), true);
}

/** Takes exact byte counts from a stream of uneven pieces. */
export class ByteReader {
  private readonly pieces: AsyncIterator<Buffer>;
  private held: Buffer[] = [];
  private size = 0;

  constructor(source: AsyncIterable<Buffer>) {
    this.pieces = source[Symbol.asyncIterator]();
  }

  /** Exactly `n` bytes; `null` when the stream has ended cleanly before the first of them. */
  async take(n: number): Promise<Buffer | null> {
    while (this.size < n) {
      const next = await this.pieces.next();
      if (next.done) {
        if (this.size === 0) return null;
        throw new BackupFileError('cut_short');
      }
      this.held.push(next.value);
      this.size += next.value.length;
    }
    const all = this.held.length === 1 ? this.held[0]! : Buffer.concat(this.held);
    this.held = [all.subarray(n)];
    this.size = all.length - n;
    return all.subarray(0, n);
  }
}

export async function* decrypt(source: AsyncIterable<Buffer>, passphrase: string): AsyncGenerator<Buffer> {
  const reader = new ByteReader(source);
  const header = await reader.take(HEADER).catch(() => null);
  if (!header || !header.subarray(0, MAGIC.length).equals(MAGIC)) throw new BackupFileError('not_a_backup');
  const key = await keyFrom(passphrase, header.subarray(MAGIC.length, MAGIC.length + SALT));
  const prefix = header.subarray(MAGIC.length + SALT);

  for (let index = 0; ; index += 1) {
    const head = await reader.take(4);
    if (!head) throw new BackupFileError('cut_short');
    const word = head.readUInt32BE();
    const last = word >= LAST;
    const length = last ? word - LAST : word;
    if (length > CHUNK) throw new BackupFileError('wrong_key_or_damaged');
    const sealed = await reader.take(length + TAG);
    if (!sealed) throw new BackupFileError('cut_short');
    const decipher = createDecipheriv('aes-256-gcm', key, nonce(prefix, index, last));
    decipher.setAAD(header);
    decipher.setAuthTag(sealed.subarray(length));
    let plain: Buffer;
    try {
      plain = Buffer.concat([decipher.update(sealed.subarray(0, length)), decipher.final()]);
    } catch {
      throw new BackupFileError('wrong_key_or_damaged');
    }
    if (plain.length > 0) yield plain;
    if (!last) continue;
    if ((await reader.take(1)) !== null) throw new BackupFileError('wrong_key_or_damaged');
    return;
  }
}
