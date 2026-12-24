import { randomUUID } from 'node:crypto';

import { API_URL, PASSWORD } from './settings.mjs';

/** Any JSON the app sends back. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface Answer {
  status: number;
  body: Json;
}

/**
 * Talks to the app's server directly, without a screen. Tests use it to prepare data quickly (a customer, an item, an
 * invoice) so that each test spends its time on the one thing it checks.
 */
export class Api {
  private token = '';
  private signedInAt = 0;

  constructor(
    private readonly email: string,
    private readonly password: string = PASSWORD,
  ) {}

  async signIn(): Promise<Json> {
    const answer = await this.send('POST', '/auth/login', { email: this.email, password: this.password }, {}, false);
    if (answer.status !== 200) throw new Error(`Could not sign in as ${this.email}: ${answer.status} ${JSON.stringify(answer.body)}`);
    this.token = answer.body.accessToken;
    this.signedInAt = Date.now();
    return answer.body;
  }

  async send(method: string, path: string, body?: object, headers: Record<string, string> = {}, withToken = true): Promise<Answer> {
    // A sign-in is good for 10 minutes.
    if (withToken && Date.now() - this.signedInAt > 8 * 60_000) await this.signIn();
    const response = await fetch(API_URL + path, {
      method,
      headers: {
        ...(withToken ? { authorization: `Bearer ${this.token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(method === 'POST' ? { 'idempotency-key': randomUUID() } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let parsed: Json = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON: a file, or an empty answer.
    }
    return { status: response.status, body: parsed };
  }

  /** Sends and expects success. A refusal stops the test and shows what the server said. */
  async must(method: string, path: string, body?: object, headers: Record<string, string> = {}): Promise<Json> {
    const answer = await this.send(method, path, body, headers);
    if (answer.status < 200 || answer.status > 299) throw new Error(`${method} ${path} was refused: ${answer.status} ${JSON.stringify(answer.body)}`);
    return answer.body;
  }
}
