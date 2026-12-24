import { crc32 } from 'node:zlib';

/**
 * A small ZIP writer for downloads of papers that are already compressed (PDF, photos, XLSX), so entries are stored as
 * they are. One file is in memory at a time. No ZIP64: the caller keeps the total far below 4 GB.
 */
export interface ZipEntry {
  /** Path inside the archive, `/` between folders. */
  path: string;
  modifiedAt: Date;
  read: () => Promise<Buffer>;
}

const UTF8_NAMES = 0x0800;

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

/** Yields the archive piece by piece; hand it to `Readable.from`. */
export async function* zipStream(entries: Iterable<ZipEntry>): AsyncGenerator<Buffer> {
  const central: Buffer[] = [];
  let offset = 0;
  let count = 0;
  for (const entry of entries) {
    const data = await entry.read();
    const name = Buffer.from(entry.path, 'utf8');
    const { time, date } = dosTime(entry.modifiedAt);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(UTF8_NAMES, 2);
    common.writeUInt16LE(0, 4); // stored
    common.writeUInt16LE(time, 6);
    common.writeUInt16LE(date, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(name.length, 22);

    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), common, name]);
    const tail = Buffer.alloc(14); // comment length, disk, attributes
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from([0x50, 0x4b, 0x01, 0x02, 20, 0]), common, tail, name]));
    offset += local.length + data.length;
    count += 1;
    yield local;
    yield data;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  yield directory;
  yield end;
}

/** One path part that is safe on every system. */
export function safePathPart(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[. ]+|[. ]+$/g, '').slice(0, 120);
  return cleaned === '' ? '_' : cleaned;
}

/** Adds " (2)", " (3)" before the extension when a path was used already. */
export function uniquePath(path: string, used: Set<string>): string {
  const dot = path.lastIndexOf('.');
  const cut = dot > path.lastIndexOf('/') + 1 ? dot : path.length;
  let candidate = path;
  for (let n = 2; used.has(candidate.toLowerCase()); n += 1) candidate = `${path.slice(0, cut)} (${n})${path.slice(cut)}`;
  used.add(candidate.toLowerCase());
  return candidate;
}
