import { createHmac, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

import { env } from '../../config/env.js';

/**
 * WhatsApp Cloud API (Meta). The only file that knows its addresses and tokens. Everything is off until the WHATSAPP_*
 * settings are filled in. Tests and local trials point WHATSAPP_API_URL at a stand-in server.
 */
const TIMEOUT_MS = 30_000;

export interface WhatsAppConfig {
  number: string;
  phoneNumberId: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
}

export function whatsappConfig(): WhatsAppConfig | null {
  const { WHATSAPP_NUMBER: number, WHATSAPP_PHONE_NUMBER_ID: phoneNumberId, WHATSAPP_ACCESS_TOKEN: accessToken, WHATSAPP_APP_SECRET: appSecret, WHATSAPP_VERIFY_TOKEN: verifyToken } = env;
  return number && phoneNumberId && accessToken && appSecret && verifyToken ? { number, phoneNumberId, accessToken, appSecret, verifyToken } : null;
}

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Meta signs the exact bytes it sends with the app's secret. */
export function isFromWhatsApp(config: WhatsAppConfig, body: string, signature: string | undefined): boolean {
  return typeof signature === 'string' && same(signature, `sha256=${createHmac('sha256', config.appSecret).update(body, 'utf8').digest('hex')}`);
}

export const isOurVerifyToken = (config: WhatsAppConfig, token: string): boolean => same(createHmac('sha256', 'verify').update(token).digest('hex'), createHmac('sha256', 'verify').update(config.verifyToken).digest('hex'));

/** The token goes only to the configured API and to the hosts Meta keeps files on. */
const MEDIA_HOSTS = ['.fbsbx.com', '.fbcdn.net', '.facebook.com', '.whatsapp.net'];
function assertMediaUrl(raw: string): URL {
  const url = new URL(raw);
  const ours = url.origin === new URL(env.WHATSAPP_API_URL).origin;
  if (!ours && !(url.protocol === 'https:' && MEDIA_HOSTS.some((h) => url.hostname.endsWith(h)))) throw new Error('WhatsApp gave a file address that is not its own.');
  return url;
}

async function call(config: WhatsAppConfig, url: string | URL, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${config.accessToken}` }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  // The answer may repeat the token or a phone number, so only its status is kept.
  if (!res.ok) throw new Error(`WhatsApp answered ${res.status}.`);
  return res;
}

/** `to` in digits with country code. Free within 24 hours of the person's last message, up to a monthly limit. */
export async function sendText(config: WhatsAppConfig, to: string, body: string): Promise<void> {
  await call(config, `${env.WHATSAPP_API_URL}/${config.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body } }),
  });
}

/** A file is fetched in two steps: ask where it is, then read it. The address works for a few minutes only. */
export async function openMedia(config: WhatsAppConfig, mediaId: string): Promise<{ stream: Readable; mimeType: string }> {
  const about = (await (await call(config, `${env.WHATSAPP_API_URL}/${encodeURIComponent(mediaId)}`)).json()) as { url?: unknown; mime_type?: unknown };
  if (typeof about.url !== 'string') throw new Error('WhatsApp gave no address for a file.');
  const res = await call(config, assertMediaUrl(about.url));
  if (!res.body) throw new Error('WhatsApp gave an empty answer for a file.');
  return { stream: Readable.fromWeb(res.body as ReadableStream), mimeType: typeof about.mime_type === 'string' ? about.mime_type : 'application/octet-stream' };
}
