import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { pack, unpack } from './backups.archive.js';
import { decrypt, encrypt } from './backups.crypto.js';
import { safeTarget } from './backups.service.js';

const KEY = 'a-long-test-secret-that-is-not-real-0001';
const MB = 1024 * 1024;

async function* pieces(...bufs: Buffer[]): AsyncGenerator<Buffer> {
  for (const b of bufs) yield b;
}
async function collect(source: AsyncIterable<Buffer>): Promise<Buffer> {
  const out: Buffer[] = [];
  for await (const b of source) out.push(b);
  return Buffer.concat(out);
}
const seal = (plain: Buffer): Promise<Buffer> => collect(encrypt(pieces(plain), KEY));
const openIt = (sealed: Buffer, key = KEY): Promise<Buffer> => collect(decrypt(pieces(sealed), key));

describe('backup encryption', () => {
  it.each([0, 1, MB - 1, MB, MB + 1, 2 * MB, 3 * MB + 17])('gives back %i bytes unchanged', async (size) => {
    const plain = randomBytes(size);
    const sealed = await seal(plain);
    expect((await openIt(sealed)).equals(plain)).toBe(true);
    if (size > 64) expect(sealed.includes(plain.subarray(0, 32))).toBe(false);
  });

  it('reads and writes the same whatever the size of the pieces', async () => {
    const plain = randomBytes(MB + 500);
    const parts = Array.from({ length: Math.ceil(plain.length / 777) }, (_, i) => plain.subarray(i * 777, (i + 1) * 777));
    const sealed = await collect(encrypt(pieces(...parts), KEY));
    const split = Array.from({ length: Math.ceil(sealed.length / 1000) }, (_, i) => sealed.subarray(i * 1000, (i + 1) * 1000));
    expect((await collect(decrypt(pieces(...split), KEY))).equals(plain)).toBe(true);
  });

  it('never makes the same file twice', async () => {
    const plain = Buffer.from('same');
    expect((await seal(plain)).equals(await seal(plain))).toBe(false);
  });

  it('refuses a wrong key, a changed byte, and a file that is not a backup', async () => {
    const sealed = await seal(randomBytes(5000));
    await expect(openIt(sealed, `${KEY}x`)).rejects.toMatchObject({ problem: 'wrong_key_or_damaged' });
    const changed = Buffer.from(sealed);
    changed[2000]! ^= 1;
    await expect(openIt(changed)).rejects.toMatchObject({ problem: 'wrong_key_or_damaged' });
    await expect(openIt(Buffer.from('hello, not a backup at all, just some text'))).rejects.toMatchObject({ problem: 'not_a_backup' });
  });

  it('refuses a file cut short, even exactly between two chunks, and one with something added', async () => {
    const sealed = await seal(randomBytes(2 * MB + 10));
    const header = 8 + 16 + 7;
    const firstChunk = header + 4 + MB + 16;
    await expect(openIt(sealed.subarray(0, firstChunk))).rejects.toMatchObject({ problem: 'cut_short' });
    await expect(openIt(sealed.subarray(0, sealed.length - 5))).rejects.toMatchObject({ problem: 'cut_short' });
    await expect(openIt(Buffer.concat([sealed, Buffer.from('x')]))).rejects.toMatchObject({ problem: 'wrong_key_or_damaged' });
    // Two whole chunks changing places.
    const size = 4 + MB + 16;
    const swapped = Buffer.concat([sealed.subarray(0, header), sealed.subarray(header + size, header + 2 * size), sealed.subarray(header, header + size), sealed.subarray(header + 2 * size)]);
    await expect(openIt(swapped)).rejects.toMatchObject({ problem: 'wrong_key_or_damaged' });
  });
});

describe('backup contents', () => {
  it('keeps names and contents, empty files included', async () => {
    const input = [
      { name: 'database.dump', data: randomBytes(3000) },
      { name: 'files/बिल/one.pdf', data: Buffer.alloc(0) },
      { name: 'files/two.bin', data: randomBytes(10) },
    ];
    const packed = pack(
      (async function* () {
        for (const f of input) yield { name: f.name, content: pieces(f.data.subarray(0, 7), f.data.subarray(7)) };
      })(),
    );
    const out: Array<{ name: string; data: Buffer }> = [];
    for await (const e of unpack(packed)) out.push({ name: e.name, data: await collect(e.content) });
    expect(out.map((f) => f.name)).toEqual(input.map((f) => f.name));
    out.forEach((f, i) => expect(f.data.equals(input[i]!.data)).toBe(true));
  });

  it('never restores a file outside the chosen folder', () => {
    expect(safeTarget('/data/files', 'files/a/b.pdf')).toBe('/data/files/a/b.pdf');
    for (const bad of ['files/../x', 'files/a/../../x', 'files//etc/passwd', 'files/', 'other/a', 'files/..\\x']) expect(() => safeTarget('/data/files', bad), bad).toThrow();
  });
});
