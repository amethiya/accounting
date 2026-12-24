import { env } from '../config/env.js';

/**
 * Alerts on phones, through Expo's push service, which hands them to Google and Apple. Off unless PUSH_SERVICE=expo.
 * Tests and local trials point PUSH_API_URL at a stand-in server.
 */
const TIMEOUT_MS = 15_000;
/** The most messages the service takes in one call. */
const BATCH = 100;

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Opens the right screen. Ids only: this passes through other companies' servers. */
  data: { alertId: string | null };
}

export const pushIsOn = (): boolean => env.PUSH_SERVICE === 'expo';

interface Ticket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** Sends the messages and returns the tokens of phones that no longer have the app. */
export async function sendPushes(messages: PushMessage[]): Promise<{ gone: string[] }> {
  const gone: string[] = [];
  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH);
    const res = await fetch(env.PUSH_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(env.PUSH_ACCESS_TOKEN ? { Authorization: `Bearer ${env.PUSH_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default', channelId: 'alerts' }))),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    // The answer may repeat a token, so only its status is kept.
    if (!res.ok) throw new Error(`The push service answered ${res.status}.`);
    const { data } = (await res.json()) as { data?: Ticket[] };
    // One ticket per message, in the same order.
    data?.forEach((ticket, n) => {
      const message = batch[n];
      if (message && ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') gone.push(message.to);
    });
  }
  return { gone };
}
