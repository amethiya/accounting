import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { env, FILE_STORAGE_ROOT } from '../config/env.js';

/**
 * Outgoing mail (T-0703 D7). Local only (HANDOFF §0, §9.11): the one transport
 * is `FileMailer`, which writes an RFC 5322 `.eml` file under
 * `${FILE_STORAGE_ROOT}/mail-outbox/` (the storage root is gitignored). A real
 * SMTP or provider transport is a later infrastructure decision behind the
 * same `Mailer` interface; no SMTP library is installed.
 *
 * Message bodies can carry secrets (an invitation link): this module never logs
 * a message, a recipient or a path beyond the file name.
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** T-1712: `Reply-To` address (one line; emitted through `headerValue`). */
  replyTo?: string;
  /** T-1712: display name for the From header (the sending company's name); the address stays the configured `MAIL_FROM`. */
  fromName?: string;
}

export interface Mailer {
  /** Returns an identifier of the stored/sent message (a file name for the file transport). */
  send(message: MailMessage): Promise<string>;
}

export const MAIL_OUTBOX_DIR = 'mail-outbox';

/** Header values are one line: a CR or LF inside one would let the content forge further headers. */
function headerValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** RFC 2047 encoded-word for a header that carries non-ASCII text. */
function encodeHeaderText(value: string): string {
  const clean = headerValue(value);
   
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/** Normalises line endings to CRLF, as RFC 5322 requires. */
function crlf(value: string): string {
  return value.replace(/\r\n|\r|\n/g, '\r\n');
}

/** `Name <address>` with the name quoted (or RFC 2047 encoded when non-ASCII); without a name, just the address. */
function fromHeader(from: string, fromName: string | undefined): string {
  const address = headerValue(from);
  const name = fromName === undefined ? '' : headerValue(fromName);
  if (name === '') return address;
   
  const phrase = /^[\x20-\x7e]*$/.test(name) ? `"${name.replace(/(["\\])/g, '\\$1')}"` : encodeHeaderText(name);
  return `${phrase} <${address}>`;
}

export function buildEml(message: MailMessage, from: string, now: Date = new Date()): string {
  const boundary = `=_${randomUUID().replace(/-/g, '')}`;
  const headers = [
    `From: ${fromHeader(from, message.fromName)}`,
    `To: ${headerValue(message.to)}`,
    ...(message.replyTo ? [`Reply-To: ${headerValue(message.replyTo)}`] : []),
    `Subject: ${encodeHeaderText(message.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomUUID()}@${headerValue(from).split('@')[1] ?? 'localhost'}>`,
    'MIME-Version: 1.0',
  ];
  const parts: string[] = [];
  if (message.html === undefined) {
    headers.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit');
    return `${headers.join('\r\n')}\r\n\r\n${crlf(message.text)}\r\n`;
  }
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  parts.push(
    `--${boundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${crlf(message.text)}\r\n`,
    `--${boundary}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${crlf(message.html)}\r\n`,
    `--${boundary}--\r\n`,
  );
  return `${headers.join('\r\n')}\r\n\r\n${parts.join('')}`;
}

export class FileMailer implements Mailer {
  constructor(
    private readonly root: string,
    private readonly from: string,
  ) {}

  async send(message: MailMessage): Promise<string> {
    const dir = resolve(this.root, MAIL_OUTBOX_DIR);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.eml`;
    const finalPath = resolve(dir, name);
    // Written complete under a temporary name, then renamed: a reader never sees half a message.
    await writeFile(`${finalPath}.part`, buildEml(message, this.from), { mode: 0o600, flag: 'wx' });
    await rename(`${finalPath}.part`, finalPath);
    return name;
  }
}

let mailer: Mailer | undefined;

/** The configured transport. `MAIL_TRANSPORT` accepts only `file` (validated in config/env.ts). */
export function getMailer(): Mailer {
  mailer ??= new FileMailer(FILE_STORAGE_ROOT, env.MAIL_FROM);
  return mailer;
}
