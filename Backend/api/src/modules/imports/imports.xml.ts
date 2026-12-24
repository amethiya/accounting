import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';

/**
 * A small streaming XML reader for Tally exports. Tally writes UTF-16 or UTF-8, files run to hundreds of megabytes and
 * contain character references XML forbids (`&#4;`), which strict parsers reject. Only the wanted objects are built as
 * trees and handed over one at a time. A DOCTYPE is refused and only the five standard entities exist, so entity
 * expansion and external entities are impossible.
 */
export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export class XmlInvalidError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'XmlInvalidError';
  }
}

const MAX_TAG = 1024 * 1024;
const MAX_DEPTH = 100;
const TAG = /<(?:[^"'>]|"[^"]*"|'[^']*')*>/y;
const ATTR = /([^\s=/<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXmlText(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] !== '#') return NAMED[body.toLowerCase()] ?? whole;
    const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
    // Tally marks its built-in names with control characters (&#4; Primary): dropped.
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return '';
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

export class XmlObjectReader {
  private buffer = '';
  private readonly path: string[] = [];
  private readonly stack: XmlNode[] = [];
  private rootSeen = false;

  constructor(
    private readonly wanted: ReadonlySet<string>,
    private readonly onObject: (node: XmlNode) => void,
  ) {}

  write(chunk: string): void {
    this.buffer += chunk;
    let pos = 0;
    for (;;) {
      const lt = this.buffer.indexOf('<', pos);
      if (lt < 0) break;
      if (lt > pos) {
        this.text(decodeXmlText(this.buffer.slice(pos, lt)));
        pos = lt;
      }
      const special = this.special(lt);
      if (special === 'wait') break;
      if (typeof special === 'number') {
        pos = special;
        continue;
      }
      TAG.lastIndex = lt;
      const m = TAG.exec(this.buffer);
      if (!m) {
        if (this.buffer.length - lt > MAX_TAG) throw new XmlInvalidError('tag too long');
        break;
      }
      this.tag(m[0]);
      pos = lt + m[0].length;
    }
    this.buffer = this.buffer.slice(pos);
  }

  end(): void {
    if (this.path.length > 0 || !this.rootSeen) throw new XmlInvalidError('file ends in the middle');
  }

  /** Comments, CDATA, declarations: the position after it, `wait` for more input, or null for an ordinary tag. */
  private special(at: number): number | 'wait' | null {
    const next = this.buffer[at + 1];
    if (next === undefined) return 'wait';
    if (next !== '!' && next !== '?') return null;
    if (next === '!' && this.buffer.length - at < 9) return 'wait';
    const until = (close: string): number | 'wait' => {
      const end = this.buffer.indexOf(close, at);
      return end < 0 ? 'wait' : end + close.length;
    };
    if (next === '?') return until('?>');
    if (this.buffer.startsWith('<!--', at)) return until('-->');
    if (this.buffer.startsWith('<![CDATA[', at)) {
      const end = until(']]>');
      if (end !== 'wait') this.text(this.buffer.slice(at + 9, end - 3));
      return end;
    }
    throw new XmlInvalidError('document types are not accepted');
  }

  private text(value: string): void {
    const top = this.stack[this.stack.length - 1];
    if (top) top.text += value;
  }

  private tag(raw: string): void {
    if (raw[1] === '/') {
      const name = raw.slice(2, -1).trim();
      if (this.path.pop() !== name) throw new XmlInvalidError(`unexpected </${name.slice(0, 40)}>`);
      const node = this.stack.pop();
      if (node && this.stack.length === 0) this.onObject(node);
      return;
    }
    const selfClosing = raw.endsWith('/>');
    const inner = raw.slice(1, selfClosing ? -2 : -1);
    const name = /^[^\s/]+/.exec(inner)?.[0];
    if (!name) throw new XmlInvalidError('empty tag');
    this.rootSeen = true;
    if (this.path.length >= MAX_DEPTH) throw new XmlInvalidError('nested too deeply');
    const parent = this.stack[this.stack.length - 1];
    let node: XmlNode | null = null;
    if (parent || this.wanted.has(name)) {
      const attrs: Record<string, string> = {};
      for (const a of inner.slice(name.length).matchAll(ATTR)) attrs[a[1]!] = decodeXmlText(a[2] ?? a[3] ?? '');
      node = { name, attrs, children: [], text: '' };
      parent?.children.push(node);
    }
    if (selfClosing) {
      if (node && !parent) this.onObject(node);
      return;
    }
    this.path.push(name);
    if (node) this.stack.push(node);
  }
}

async function encodingOf(path: string): Promise<'utf-8' | 'utf-16le' | 'utf-16be'> {
  const file = await open(path, 'r');
  try {
    const head = Buffer.alloc(4);
    await file.read(head, 0, 4, 0);
    if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0x3c && head[1] === 0)) return 'utf-16le';
    if ((head[0] === 0xfe && head[1] === 0xff) || (head[0] === 0 && head[1] === 0x3c)) return 'utf-16be';
    return 'utf-8';
  } finally {
    await file.close();
  }
}

export async function readXmlObjects(path: string, wanted: ReadonlySet<string>, onObject: (node: XmlNode) => void): Promise<void> {
  const decoder = new TextDecoder(await encodingOf(path));
  const reader = new XmlObjectReader(wanted, onObject);
  for await (const chunk of createReadStream(path, { highWaterMark: 256 * 1024 })) reader.write(decoder.decode(chunk as Buffer, { stream: true }));
  reader.write(decoder.decode());
  reader.end();
}
