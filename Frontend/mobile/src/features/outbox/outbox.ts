import type { ExpenseReceiptResponse, PortalUploadResponse } from '@books/shared';
import { create } from 'zustand';

import { ApiError } from '../../shared/api/client';
import { sendPapers, uploadReceipt } from '../../shared/api/endpoints';
import { dropKept, keepForSending, keptAddress, papersBody, readKeptList, writeKeptList } from '../../shared/lib/files';
import type { PickedFile } from '../../shared/lib/files';
import { useSession } from '../../shared/session/store';

/**
 * Papers and bill photos on their way to the server. Each one is first kept on the phone, then sent, so a weak signal
 * never loses a photo. What could not be sent waits here and goes by itself when the internet is back and the app is open.
 */
export interface Outgoing {
  id: string;
  userId: string;
  companyId: string;
  kind: 'papers' | 'receipt';
  fields: Record<string, string>;
  files: PickedFile[];
  /** Set when the server said no. It then waits for the person, because sending it again would be refused again. */
  refused: { status: number; code: string; reason?: string; params?: Record<string, string | number> } | null;
}
type New = Pick<Outgoing, 'companyId' | 'kind' | 'fields' | 'files'>;
export interface Answers {
  papers: PortalUploadResponse;
  receipt: ExpenseReceiptResponse;
}

function saved(): Outgoing[] {
  try {
    const list = JSON.parse(readKeptList() ?? '[]') as Outgoing[];
    return Array.isArray(list) ? list.map((item) => ({ ...item, files: item.files.map((f) => ({ ...f, uri: keptAddress(item.id, f.uri) })) })) : [];
  } catch {
    return [];
  }
}

interface OutboxState {
  items: Outgoing[];
  /** Goes up whenever something arrived, so the lists on screen load again. */
  sent: number;
}
export const useOutbox = create<OutboxState>(() => ({ items: saved(), sent: 0 }));

function setItems(items: Outgoing[]): void {
  useOutbox.setState({ items });
  writeKeptList(JSON.stringify(items));
}
const change = (id: string, next: Partial<Outgoing>) => setItems(useOutbox.getState().items.map((i) => (i.id === id ? { ...i, ...next } : i)));

export function removeOutgoing(id: string): void {
  setItems(useOutbox.getState().items.filter((i) => i.id !== id));
  dropKept(id);
}

/** Signing out empties it. Someone else signing in on this phone never sends, or sees, what the last person left. */
export function keepOnlyOf(userId: string | null): void {
  for (const item of useOutbox.getState().items) if (item.userId !== userId) removeOutgoing(item.id);
}

/** No answer, too busy, or signed out in between: worth trying again later. */
export const isWorthRetrying = (error: unknown): boolean => !(error instanceof ApiError) || error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500;

async function deliver(item: Outgoing): Promise<PortalUploadResponse | ExpenseReceiptResponse> {
  const body = await papersBody(item.fields, item.files);
  const answer = await (item.kind === 'papers' ? sendPapers(body, item.companyId) : uploadReceipt(body, item.companyId));
  removeOutgoing(item.id);
  useOutbox.setState((s) => ({ sent: s.sent + 1 }));
  return answer;
}

/** One upload at a time: a weak signal carries one photo better than five. */
let lane: Promise<unknown> = Promise.resolve();
function inLane<R>(task: () => Promise<R>): Promise<R> {
  const next = lane.then(task, task);
  lane = next.catch(() => undefined);
  return next;
}

/** The server's answer, or null when it waits for the internet. A clear "no" is thrown and nothing is kept. */
export function sendOrKeep<K extends keyof Answers>(what: New & { kind: K }): Promise<Answers[K] | null> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const item: Outgoing = { ...what, id, userId: useSession.getState().user?.id ?? '', files: keepForSending(id, what.files), refused: null };
  setItems([...useOutbox.getState().items, item]);
  return inLane(async () => {
    try {
      return (await deliver(item)) as Answers[K];
    } catch (error) {
      if (isWorthRetrying(error)) return null;
      removeOutgoing(id);
      throw error;
    }
  });
}

/** Sends what waits, oldest first. Stops at the first sign that there is still no internet. */
export function sendWaiting(): Promise<void> {
  return inLane(async () => {
    for (const { id } of useOutbox.getState().items) {
      const item = useOutbox.getState().items.find((i) => i.id === id);
      if (!item || item.refused || item.userId !== useSession.getState().user?.id) continue;
      try {
        await deliver(item);
      } catch (error) {
        if (isWorthRetrying(error)) return;
        const { status, code, reason, params } = error as ApiError;
        change(id, { refused: { status, code, ...(reason ? { reason } : {}), ...(params ? { params } : {}) } });
      }
    }
  });
}

/** The person asks to try a refused one again, for example after the plan was paid. */
export function tryAgain(id: string): Promise<void> {
  change(id, { refused: null });
  return sendWaiting();
}

/** Kept so that the "no internet" screen knows whether this person sends papers, without asking the server. */
export const senderMark = (userId: string | undefined, companyId: string | undefined): string => `${userId ?? ''}:${companyId ?? ''}`;
