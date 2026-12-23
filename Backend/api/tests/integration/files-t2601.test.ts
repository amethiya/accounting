import type { FileView } from '@books/shared';
import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { readdirSync, rmSync } from 'node:fs';
import type { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TEST_STORAGE } from './helpers/files-env.js';
import { loadDemoIds, type DemoIds } from './helpers/t0209-fixtures.js';
import { loginAs } from './helpers/t0301-fixtures.js';
import { readyTestApp } from './helpers/test-app.js';

/**
 * T-2601 - the company file store over HTTP, against the real database and its row level security. Every file is
 * random bytes and the files this suite adds are deleted at the end, so it can run again on the same database. The one
 * client request it makes stays, because request messages are append-only.
 */

const TAG = `t2601-${Date.now()}`;
const PDF = 'application/pdf';
const pdf = (): Buffer => Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(400)]);

let app: FastifyInstance;
let admin: Client;
let demo: DemoIds;
const tokens: Record<string, string> = {};
const purchaseIds: string[] = [];

interface Paper {
  name: string;
  bytes: Buffer;
  type?: string;
}

function as(role: string, method: 'get' | 'post' | 'put' | 'delete', path: string, companyId = demo.companyAId): request.Test {
  const agent = request(app.server);
  return agent[method](`/api/v1${path}`)
    .set('Authorization', `Bearer ${tokens[role]}`)
    .set('X-Company-Id', companyId);
}

function upload(role: string, folder: string, papers: Paper[], note?: string): request.Test {
  let req = as(role, 'post', '/files').field('folder', folder);
  if (note !== undefined) req = req.field('note', note);
  for (const p of papers) req = req.attach('file', p.bytes, { filename: p.name, contentType: p.type ?? PDF });
  return req;
}

async function added(role: string, folder: string, name: string, bytes = pdf()): Promise<FileView> {
  const res = await upload(role, folder, [{ name, bytes }], TAG);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { files: FileView[] }).files[0]!;
}

const reasonOf = (res: request.Response): string | undefined => (res.body as { error?: { reason?: string } }).error?.reason;
const rowsOf = (res: request.Response): FileView[] => {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { data: FileView[] }).data;
};
const onDisk = (): number => readdirSync(TEST_STORAGE, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
const storedRows = async (): Promise<number> => Number((await admin.query<{ n: string }>('SELECT count(*) AS n FROM document_files')).rows[0]!.n);

beforeAll(async () => {
  const pg = await import('pg');
  admin = new pg.Client({ connectionString: process.env['DATABASE_MIGRATION_URL'] });
  await admin.connect();
  demo = await loadDemoIds(admin);
  const { buildApp } = await import('../../src/app.js');
  app = buildApp();
  await readyTestApp(app);
  for (const role of ['business-owner', 'ca-manager', 'ca-staff', 'data-entry-operator', 'sales-user', 'auditor', 'b-operator']) tokens[role] = await loginAs(app, role);
}, 60_000);

afterAll(async () => {
  await admin.query('DELETE FROM document_files WHERE note = $1 OR file_name LIKE $2', [TAG, `${TAG}%`]);
  if (purchaseIds.length > 0) await admin.query('DELETE FROM purchase_attachments WHERE id = ANY($1)', [purchaseIds]);
  await admin.end();
  await app.close();
  rmSync(TEST_STORAGE, { recursive: true, force: true });
});

describe('adding and finding', () => {
  it('adds several files at once and finds them by name, note and folder', async () => {
    const res = await upload('business-owner', 'registration', [{ name: `${TAG}-gst.pdf`, bytes: pdf() }, { name: `${TAG}-pan.pdf`, bytes: pdf() }], TAG);
    expect(res.status).toBe(201);
    expect(res.body.files).toHaveLength(2);
    expect(rowsOf(await as('ca-manager', 'get', `/files?search=${TAG}-gst`)).map((f) => f.fileName)).toEqual([`${TAG}-gst.pdf`]);
    expect(rowsOf(await as('ca-manager', 'get', `/files?search=${TAG}&folder=registration`))).toHaveLength(2);
    expect(rowsOf(await as('ca-manager', 'get', `/files?search=${TAG}&folder=insurance`))).toHaveLength(0);
  });

  it('pages through the list in order', async () => {
    const res = await as('business-owner', 'get', `/files?search=${TAG}&folder=registration&pageSize=1&page=2&sort=fileName:asc`);
    expect(rowsOf(res).map((f) => f.fileName)).toEqual([`${TAG}-pan.pdf`]);
    expect(res.body).toMatchObject({ total: 2, totalPages: 2, page: 2 });
  });

  it('gives back the same bytes with safe headers', async () => {
    const bytes = pdf();
    const file = await added('business-owner', 'agreements', `${TAG}-lease.pdf`, bytes);
    const res = await as('ca-manager', 'get', `/files/store/${file.id}/content`).buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on('data', (c: Buffer) => parts.push(c)).on('end', () => done(null, Buffer.concat(parts)));
    });
    expect(res.status).toBe(200);
    expect(bytes.equals(res.body as Buffer)).toBe(true);
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('refused uploads leave nothing behind', () => {
  const cases: [string, () => request.Test, number][] = [
    ['a program named .pdf', () => upload('business-owner', 'other', [{ name: 'a.pdf', bytes: Buffer.from('MZ program') }]), 415],
    ['an empty file', () => upload('business-owner', 'other', [{ name: 'a.pdf', bytes: Buffer.alloc(0) }]), 422],
    ['more than 10 MB', () => upload('business-owner', 'other', [{ name: 'a.pdf', bytes: Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024)]) }]), 413],
    ['an unknown folder', () => upload('business-owner', 'nope', [{ name: 'a.pdf', bytes: pdf() }]), 400],
    ['a folder that fills itself', () => upload('business-owner', 'purchase_papers', [{ name: 'a.pdf', bytes: pdf() }]), 400],
    ['no file at all', () => upload('business-owner', 'other', []), 400],
    ['one good and one bad file', () => upload('business-owner', 'other', [{ name: 'a.pdf', bytes: pdf() }, { name: 'b.pdf', bytes: Buffer.from('MZ') }]), 415],
  ];
  it.each(cases)('%s', async (_what, send, status) => {
    const before = [await storedRows(), onDisk()];
    expect((await send()).status).toBe(status);
    expect([await storedRows(), onDisk()]).toEqual(before);
  });

  it('a second copy of a file, together with the new file sent with it', async () => {
    const bytes = pdf();
    await added('business-owner', 'other', `${TAG}-once.pdf`, bytes);
    const before = [await storedRows(), onDisk()];
    const res = await upload('business-owner', 'loans', [{ name: 'new.pdf', bytes: pdf() }, { name: 'copy.pdf', bytes }]);
    expect(res.status).toBe(409);
    expect(reasonOf(res)).toBe('DOCUMENT_FILE_DUPLICATE');
    expect([await storedRows(), onDisk()]).toEqual(before);
  });
});

describe('who may do what', () => {
  it('hides tax returns from someone who may not see profit figures, in every way of asking', async () => {
    const itr = await added('business-owner', 'tax_returns', `${TAG}-itr.pdf`);
    const operator = 'data-entry-operator';
    expect(rowsOf(await as(operator, 'get', `/files?search=${TAG}-itr`))).toEqual([]);
    expect(rowsOf(await as(operator, 'get', '/files?folder=tax_returns'))).toEqual([]);
    const { folders } = (await as(operator, 'get', '/files/folders')).body as { folders: { folder: string }[] };
    expect(folders.map((f) => f.folder)).not.toContain('tax_returns');
    expect(folders.map((f) => f.folder)).not.toContain('financials');
    expect((await as(operator, 'get', `/files/store/${itr.id}/content`)).status).toBe(404);
    expect((await as(operator, 'put', `/files/${itr.id}`).send({ folder: 'other' })).status).toBe(404);
    expect((await as(operator, 'delete', `/files/${itr.id}`)).status).toBe(404);
    expect(reasonOf(await upload(operator, 'financials', [{ name: 'a.pdf', bytes: pdf() }]))).toBe('DOCUMENT_FILE_FOLDER_NOT_ALLOWED');
  });

  it('does not let someone move their own file into a folder they cannot see', async () => {
    const file = await added('data-entry-operator', 'other', `${TAG}-oper.pdf`);
    expect(reasonOf(await as('data-entry-operator', 'put', `/files/${file.id}`).send({ folder: 'financials' }))).toBe('DOCUMENT_FILE_FOLDER_NOT_ALLOWED');
  });

  it('lets an auditor read but not add, and keeps a sales user out', async () => {
    const { folders } = (await as('auditor', 'get', '/files/folders')).body as { folders: { canAdd: boolean }[] };
    expect(folders.length).toBeGreaterThan(0);
    expect(folders.some((f) => f.canAdd)).toBe(false);
    expect((await upload('auditor', 'other', [{ name: 'a.pdf', bytes: pdf() }])).status).toBe(403);
    expect((await as('sales-user', 'get', '/files')).status).toBe(403);
  });

  it("keeps one company's files from another", async () => {
    const file = await added('business-owner', 'other', `${TAG}-private.pdf`);
    const B = demo.companyBId;
    expect((await as('b-operator', 'get', `/files/store/${file.id}/content`, B)).status).toBe(404);
    expect((await as('b-operator', 'put', `/files/${file.id}`, B).send({ note: 'x' })).status).toBe(404);
    expect((await as('b-operator', 'delete', `/files/${file.id}`, B)).status).toBe(404);
    expect(rowsOf(await as('b-operator', 'get', `/files?search=${TAG}`, B))).toEqual([]);
    expect([403, 404]).toContain((await as('b-operator', 'get', '/files')).status);
  });

  it('shows the database role nothing when no company is set', async () => {
    const pg = await import('pg');
    const plain = new pg.Client({ connectionString: process.env['DATABASE_URL'] });
    await plain.connect();
    try {
      expect((await plain.query('SELECT id FROM document_files')).rows).toEqual([]);
      expect((await plain.query('SELECT id FROM company_files_index')).rows).toEqual([]);
    } finally {
      await plain.end();
    }
  });
});

describe('changing and removing', () => {
  it('renames safely, moves, clears the note and records it', async () => {
    const file = await added('business-owner', 'registration', `${TAG}-old.pdf`);
    const res = await as('ca-staff', 'put', `/files/${file.id}`).send({ fileName: `../${TAG} new`, folder: 'insurance', note: '' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fileName: `${TAG} new.pdf`, folder: 'insurance', note: null });
    expect((await as('ca-staff', 'put', `/files/${file.id}`).send({})).status).toBe(400);
    const log = await admin.query(`SELECT id FROM audit_log WHERE entity_id = $1 AND action = 'documents.file_updated'`, [file.id]);
    expect(log.rows).toHaveLength(1);
  });

  it("refuses to remove someone else's file without the delete right, and keeps the bytes when the owner removes it", async () => {
    const bytes = pdf();
    const file = await added('business-owner', 'other', `${TAG}-gone.pdf`, bytes);
    expect(reasonOf(await as('ca-staff', 'delete', `/files/${file.id}`))).toBe('DOCUMENT_FILE_REMOVE_NOT_ALLOWED');
    const before = onDisk();
    expect((await as('business-owner', 'delete', `/files/${file.id}`)).status).toBe(204);
    expect((await as('business-owner', 'get', `/files/store/${file.id}/content`)).status).toBe(404);
    expect(onDisk()).toBe(before);
    const actions = await admin.query<{ action: string }>('SELECT action FROM audit_log WHERE entity_id = $1 ORDER BY action', [file.id]);
    expect(actions.rows.map((r) => r.action)).toEqual(['documents.file_added', 'documents.file_removed']);
    // A removed paper does not block adding it again.
    await added('business-owner', 'other', `${TAG}-again.pdf`, bytes);
  });
});

describe('files that belong to something else', () => {
  it('lists a bill attachment with its bill, read-only', async () => {
    const bill = await admin.query<{ id: string }>(`SELECT id FROM purchase_documents WHERE company_id = $1 AND doc_type = 'purchase_bill' AND status IN ('draft', 'posted') LIMIT 1`, [demo.companyAId]);
    const billId = bill.rows[0]?.id;
    expect(billId, 'the demo seed has a purchase bill').toBeDefined();
    const sent = await as('business-owner', 'post', `/purchase/documents/${billId}/attachments`).attach('file', pdf(), { filename: `${TAG}-bill.pdf`, contentType: PDF });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const [row] = rowsOf(await as('business-owner', 'get', `/files?search=${TAG}-bill`));
    purchaseIds.push(row!.id);
    expect(row).toMatchObject({ source: 'purchase', folder: 'purchase_papers', canOpen: true, canEdit: false, canRemove: false, parent: { type: 'purchase_bill', id: billId } });
    expect((await as('business-owner', 'get', `/files/purchase/${row!.id}/content`)).status).toBe(200);
    expect((await as('business-owner', 'delete', `/files/${row!.id}`)).status).toBe(404);
  });

  it("never shows the client a file on the accountant's internal note", async () => {
    const made = await as('ca-manager', 'post', '/client-requests').send({ kind: 'document', title: `${TAG} papers`, body: 'Please upload' });
    const requestId = (made.body as { request: { id: string } }).request.id;
    const sent = await as('ca-manager', 'post', `/client-requests/${requestId}/files`).field('visibility', 'internal').attach('file', pdf(), { filename: `${TAG}-note.pdf`, contentType: PDF });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const [firm] = rowsOf(await as('ca-manager', 'get', `/files?search=${TAG}-note`));
    expect(firm).toMatchObject({ source: 'request', internal: true });
    expect(rowsOf(await as('business-owner', 'get', `/files?search=${TAG}-note`))).toEqual([]);
    expect((await as('business-owner', 'get', `/files/request/${firm!.id}/content`)).status).toBe(404);
  });
});
