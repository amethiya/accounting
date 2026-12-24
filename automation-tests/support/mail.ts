import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect } from '@playwright/test';

import { WORK_DIR } from './settings.mjs';

/** The test copy never sends real e-mail. It writes each one to a file, and this waits for the link inside the last one. */
export async function linkInMailTo(address: string, link: RegExp): Promise<string> {
  const folder = join(WORK_DIR, 'storage', 'mail-outbox');
  let found = '';
  await expect
    .poll(() => {
      const mails = (readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith('.eml')).map((name) => join(folder, name));
      mails.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
      const mail = mails.map((file) => readFileSync(file, 'utf8')).find((text) => text.includes(`To: ${address}`));
      found = mail?.match(link)?.[0] ?? '';
      return found;
    }, { message: `an e-mail to ${address} with a link`, timeout: 30_000 })
    .not.toBe('');
  return found;
}
