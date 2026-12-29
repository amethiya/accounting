import { gstinCheckChar } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers of many different requests, read by field name
export type Json = any;

/** One file of an upload. */
export interface SampleFile {
  name: string;
  type: string;
  data: Buffer;
}

/** One person using the app's own requests. */
export class Client {
  private token = '';
  private signedInAt = 0;

  constructor(
    private readonly app: FastifyInstance,
    private readonly email: string,
    private readonly password: string,
  ) {}

  private async signIn(): Promise<void> {
    const answer = await this.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: this.email, password: this.password } });
    if (answer.statusCode !== 200) throw new Error(`Signing in failed: ${answer.body}`);
    this.token = answer.json<{ accessToken: string }>().accessToken;
    this.signedInAt = Date.now();
  }

  private async request(scope: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, payload?: object | Buffer, contentType?: string): Promise<Json> {
    if (Date.now() - this.signedInAt > 8 * 60_000) await this.signIn();
    const answer = await this.app.inject({
      method,
      url: `/api/v1${path}`,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(scope ? { [scope === 'platform' || scope.includes(':') ? 'x-scope' : 'x-company-id']: scope } : {}),
        ...(method === 'POST' ? { 'idempotency-key': randomUUID() } : {}),
        ...(contentType ? { 'content-type': contentType } : {}),
      },
      ...(payload ? { payload } : {}),
    });
    if (answer.statusCode > 299) throw new Error(`${method} ${path} was refused: ${answer.statusCode} ${answer.body}`);
    return answer.body ? answer.json() : null;
  }

  /** `scope` is the company's id, the firm written as `ca_firm:<id>`, or `platform`. */
  send(scope: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, payload?: object): Promise<Json> {
    return this.request(scope, method, path, payload);
  }

  /** The way a browser sends files: the text fields first, then the files. */
  upload(scope: string, path: string, files: SampleFile[], fields: Record<string, string> = {}): Promise<Json> {
    const boundary = `sample-${randomUUID()}`;
    const parts: Buffer[] = Object.entries(fields).map(([name, value]) => Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
    for (const file of files) {
      parts.push(Buffer.from(`--${boundary}\r\ncontent-disposition: form-data; name="file"; filename="${file.name}"\r\ncontent-type: ${file.type}\r\n\r\n`), file.data, Buffer.from('\r\n'));
    }
    parts.push(Buffer.from(`--${boundary}--\r\n`));
    return this.request(scope, 'POST', path, Buffer.concat(parts), `multipart/form-data; boundary=${boundary}`);
  }
}

export const money = (value: number): string => value.toFixed(2);
/** A GSTIN whose last character is the real check digit, so the GST screens accept it. */
export const gstinOf = (state: string, pan: string): string => `${state}${pan}1Z${gstinCheckChar(`${state}${pan}1Z`) ?? ''}`;
export const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 1 April of this financial year; of the one before while this one is younger than three months, so there is always something to see. */
export function firstDay(now: string): string {
  const [year, month] = now.split('-').map(Number) as [number, number];
  return `${month >= 7 ? year : year - 1}-04-01`;
}

/** The same "random" numbers at every run, so the sample companies always look alike. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

export const csv = (rows: string[][]): Buffer => Buffer.from(rows.map((row) => row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(',')).join('\r\n'));

/** A one-page PDF with a few lines of text. */
export function pdf(lines: string[]): Buffer {
  const text = lines.map((line) => `(${line.replace(/[^\x20-\x7e]/g, ' ').replace(/[\\()]/g, '\\$&')}) Tj T*`).join('\n');
  const content = `BT /F1 14 Tf 60 770 Td 24 TL\n${text}\nET`;
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((body, n) => {
    const at = file.length;
    file += `${n + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const table = file.length;
  file += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(file, 'latin1');
}
