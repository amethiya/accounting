import { randomUUID } from 'node:crypto';

import { API_URL } from './settings.mjs';
import { test as base } from './test.ts';

/** Screens of the admin portal, opened by a platform admin of its own for each browser at work: a person can be signed in at one place only. */
export const test = base.extend<object>({
  portal: 'admin',
  person: async ({}, use, info) => use(`autotest-setup${6 + info.parallelIndex}@example.com`),
});

/** A request sent by a visitor of the public website, without its screen. */
export async function askForDemo(name: string, message: string): Promise<void> {
  const response = await fetch(`${API_URL}/public/website-leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ name, email: 'visitor@example.com', audience: 'accountant', message, consent: true, consentVersion: '2026-12', locale: 'en' }),
  });
  if (!response.ok) throw new Error(`The request was refused: ${response.status} ${await response.text()}`);
}
