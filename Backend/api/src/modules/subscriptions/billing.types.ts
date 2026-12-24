import type { PoolClient } from 'pg';

/** Who sells: the platform, or a partner reselling to its own client companies (M43). */
export type Issuer = { type: 'platform'; id: null } | { type: 'partner'; id: string };
export const PLATFORM: Issuer = { type: 'platform', id: null };

/** Who buys. */
export interface Subject {
  type: 'partner' | 'company';
  id: string;
}

/** `userId` null = the renewal job or a payment notification. */
export interface BillingActor {
  userId: string | null;
  ip?: string;
  requestId?: string;
}

export interface BillingCtx {
  client: PoolClient;
  issuer: Issuer;
  actor: BillingActor;
}
