import { removeOutgoing, sendOrKeep, sendWaiting, tryAgain, useOutbox } from '../src/features/outbox/outbox';
import { useSession } from '../src/shared/session/store';

/** The phone's own storage, in memory. */
const mockDisk = new Map<string, string>();
jest.mock('expo-intent-launcher', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-file-system', () => {
  class Place {
    uri: string;
    constructor(...parts: (string | Place)[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    create() {}
    get exists() {
      return [...mockDisk.keys()].some((k) => k === this.uri || k.startsWith(`${this.uri}/`));
    }
    delete() {
      for (const k of [...mockDisk.keys()]) if (k === this.uri || k.startsWith(`${this.uri}/`)) mockDisk.delete(k);
    }
    copySync(to: Place) {
      mockDisk.set(to.uri, mockDisk.get(this.uri) ?? '');
    }
    textSync() {
      return mockDisk.get(this.uri) ?? '';
    }
    writeSync(text: string) {
      mockDisk.set(this.uri, text);
    }
    bytes() {
      return Promise.resolve(new Uint8Array());
    }
  }
  return { Paths: { cache: 'cache', document: 'document' }, Directory: Place, File: Place };
});

const server = jest.fn<Promise<Response>, [string, RequestInit]>();
const answer = (status: number, body: unknown = {}) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const noSignal = () => Promise.reject(new TypeError('network'));
const paper = (name = 'bill one.jpg') => ({ kind: 'papers' as const, companyId: 'c1', fields: { kind: 'purchase_bill', period: '2026-12' }, files: [{ uri: 'camera/x.jpg', name, size: 5 }] });
const waiting = () => useOutbox.getState().items;

beforeEach(async () => {
  for (const { id } of waiting()) removeOutgoing(id);
  server.mockReset();
  globalThis.fetch = server as unknown as typeof fetch;
  mockDisk.set('camera/x.jpg', 'photo');
  await useSession.getState().begin({ refreshToken: 'r1', user: { id: 'u1', email: 'a@b.test', fullName: 'Asha' }, workspace: { kind: 'company', id: 'c1', name: 'Shop' } }, 'a1');
  useSession.setState({ status: 'signedIn' });
});

it('sends at once and leaves nothing behind when there is a signal', async () => {
  server.mockImplementation(() => answer(201, { created: 1 }));
  await expect(sendOrKeep(paper())).resolves.toEqual({ created: 1 });
  expect(waiting()).toEqual([]);
  expect([...mockDisk.keys()].filter((k) => k.endsWith('.jpg'))).toEqual(['camera/x.jpg']);
});

it('keeps its own copy without a signal, and sends it once later', async () => {
  server.mockImplementation(noSignal);
  await expect(sendOrKeep(paper())).resolves.toBeNull();
  // The camera's copy may be gone by then.
  mockDisk.delete('camera/x.jpg');
  expect(waiting()).toHaveLength(1);
  expect(mockDisk.get(waiting()[0]!.files[0]!.uri)).toBe('photo');
  expect(mockDisk.get('document/outbox/list.json')).toContain('bill one.jpg');
  server.mockClear();
  server.mockImplementation(() => answer(201));
  await Promise.all([sendWaiting(), sendWaiting()]);
  expect(server).toHaveBeenCalledTimes(1);
  expect(waiting()).toEqual([]);
});

it('says at once what the server refuses, and keeps nothing', async () => {
  server.mockImplementation(() => answer(400, { error: { code: 'VALIDATION_FAILED', message: 'x' } }));
  await expect(sendOrKeep(paper())).rejects.toMatchObject({ status: 400 });
  expect(waiting()).toEqual([]);
});

it('does not send a refused one again and again, only when the person asks', async () => {
  server.mockImplementation(noSignal);
  await sendOrKeep(paper());
  server.mockImplementation(() => answer(403, { error: { code: 'FORBIDDEN', message: 'x' } }));
  await sendWaiting();
  expect(waiting()[0]?.refused).toMatchObject({ status: 403 });
  server.mockClear();
  await sendWaiting();
  expect(server).not.toHaveBeenCalled();
  server.mockImplementation(() => answer(201));
  await tryAgain(waiting()[0]!.id);
  expect(waiting()).toEqual([]);
});

it('never sends or keeps what another person left', async () => {
  server.mockImplementation(noSignal);
  await sendOrKeep(paper());
  useSession.setState({ user: { id: 'u2', email: 'c@d.test', fullName: 'Ravi' } });
  server.mockClear();
  await sendWaiting();
  expect(server).not.toHaveBeenCalled();
});
