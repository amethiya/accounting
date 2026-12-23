import { BackupFileError, ByteReader } from './backups.crypto.js';

/**
 * What is inside the encryption: named entries one after another, each streamed without knowing its size first.
 *
 *   entry   4 bytes name length | name | pieces of (4 bytes length | bytes) | 4 zero bytes
 *   end     4 zero bytes
 */
export interface ArchiveEntry {
  name: string;
  content: AsyncIterable<Buffer>;
}

const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

export async function* pack(entries: AsyncIterable<ArchiveEntry>): AsyncGenerator<Buffer> {
  for await (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    yield Buffer.concat([u32(name.length), name]);
    for await (const piece of entry.content) {
      if (piece.length === 0) continue;
      yield u32(piece.length);
      yield piece;
    }
    yield u32(0);
  }
  yield u32(0);
}

const MAX_NAME = 4096;
const MAX_PIECE = 64 * 1024 * 1024;

/** Each entry's content must be read to its end (or skipped with `drain`) before the next one is asked for. */
export async function* unpack(source: AsyncIterable<Buffer>): AsyncGenerator<ArchiveEntry> {
  const reader = new ByteReader(source);
  const must = async (n: number): Promise<Buffer> => {
    const bytes = await reader.take(n);
    if (!bytes) throw new BackupFileError('cut_short');
    return bytes;
  };
  for (;;) {
    const nameLength = (await must(4)).readUInt32BE();
    if (nameLength === 0) {
      // Read to the very end: the last chunk's seal is what proves nothing is missing.
      if ((await reader.take(1)) !== null) throw new BackupFileError('wrong_key_or_damaged');
      return;
    }
    if (nameLength > MAX_NAME) throw new BackupFileError('wrong_key_or_damaged');
    const name = (await must(nameLength)).toString('utf8');
    let ended = false;
    const content = (async function* () {
      for (;;) {
        const length = (await must(4)).readUInt32BE();
        if (length === 0) {
          ended = true;
          return;
        }
        if (length > MAX_PIECE) throw new BackupFileError('wrong_key_or_damaged');
        yield await must(length);
      }
    })();
    yield { name, content };
    if (!ended) throw new Error(`The backup entry "${name}" was not read to its end.`);
  }
}

export async function drain(content: AsyncIterable<Buffer>): Promise<number> {
  let bytes = 0;
  for await (const piece of content) bytes += piece.length;
  return bytes;
}
