import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { safePathPart, uniquePath, zipStream } from './zip.js';

async function build(files: Record<string, Buffer>): Promise<Buffer> {
  const parts: Buffer[] = [];
  const entries = Object.entries(files).map(([path, data]) => ({ path, modifiedAt: new Date('2026-12-01T10:20:30Z'), read: async () => data }));
  for await (const part of zipStream(entries)) parts.push(part);
  return Buffer.concat(parts);
}

describe('zipStream', () => {
  it('makes an archive another program opens, with the same bytes and names in any script', async () => {
    const files = { '2026-12/Sales bills/a.pdf': Buffer.from('%PDF-1.4 hello'), 'शर्मा ट्रेडर्स/बिल.txt': Buffer.from('नमस्ते'), 'empty.txt': Buffer.alloc(0) };
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    try {
      writeFileSync(join(dir, 'a.zip'), await build(files));
      const script = 'import sys,zipfile,json,base64\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:base64.b64encode(z.read(n)).decode() for n in z.namelist()}))';
      const out = JSON.parse(execFileSync('python3', ['-I', '-c', script, join(dir, 'a.zip')], { encoding: 'utf8' })) as Record<string, string>;
      expect(Object.keys(out)).toEqual(Object.keys(files));
      for (const [name, data] of Object.entries(files)) expect(Buffer.from(out[name]!, 'base64').equals(data)).toBe(true);
      expect(readFileSync(join(dir, 'a.zip')).subarray(0, 4).toString('hex')).toBe('504b0304');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('names inside the archive', () => {
  it('cannot climb out of the folder they are unpacked into', () => {
    expect(safePathPart('../../etc/passwd')).toBe('-..-etc-passwd');
    expect(safePathPart('..')).toBe('_');
    expect(safePathPart('C:\\bill?.pdf')).toBe('C--bill-.pdf');
  });

  it('numbers files that would have the same name, ignoring letter case', () => {
    const used = new Set<string>();
    expect(['a/Bill.pdf', 'a/bill.pdf', 'a/bill.pdf', 'b/bill.pdf', 'a/noext', 'a/noext'].map((p) => uniquePath(p, used))).toEqual([
      'a/Bill.pdf',
      'a/bill (2).pdf',
      'a/bill (3).pdf',
      'b/bill.pdf',
      'a/noext',
      'a/noext (2)',
    ]);
  });
});
