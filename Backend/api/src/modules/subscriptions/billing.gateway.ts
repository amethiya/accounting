import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { API_PREFIX } from '../../config/constants.js';
import { API_PUBLIC_URL, env } from '../../config/env.js';

/**
 * T-2204: the only place that knows how money is collected online. A real payment service is one more class here plus a
 * value of PAYMENT_GATEWAY; nothing else changes. Until one is chosen (it needs a contract and keys), only the test
 * gateway exists, and it is never available in production: customers pay by bank transfer and finance marks the bill paid.
 */
export interface PaymentEvent {
  ref: string;
  outcome: 'succeeded' | 'failed';
  amount: string;
}

export interface PaymentGateway {
  readonly name: string;
  /** Starts a payment. `ref` is the service's own id for it and comes back in the notification. */
  createCheckout(input: { amount: string; currency: string; billNumber: string }): Promise<{ ref: string; url: string }>;
  /** The event in a genuine notification, or null. `rawBody` is the exact text received: the signature covers it. */
  verifyWebhook(rawBody: string, signature: string | undefined): PaymentEvent | null;
  refund(ref: string, amount: string): Promise<void>;
}

export const SIGNATURE_HEADER = 'x-payment-signature';

/** Test gateway: no money moves. Its "payment page" is a plain page of this API with a succeed and a fail button. */
export class MockPaymentGateway implements PaymentGateway {
  readonly name = 'mock';

  constructor(private readonly secret: string) {}

  createCheckout(): Promise<{ ref: string; url: string }> {
    const ref = randomBytes(24).toString('hex');
    return Promise.resolve({ ref, url: `${API_PUBLIC_URL}${API_PREFIX}/billing/mock/checkout/${ref}` });
  }

  sign(rawBody: string): string {
    return createHmac('sha256', this.secret).update(rawBody).digest('hex');
  }

  verifyWebhook(rawBody: string, signature: string | undefined): PaymentEvent | null {
    const expected = Buffer.from(this.sign(rawBody));
    const given = Buffer.from(signature ?? '');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    let body: Partial<PaymentEvent>;
    try {
      body = JSON.parse(rawBody) as Partial<PaymentEvent>;
    } catch {
      return null;
    }
    const { ref, outcome, amount } = body ?? {};
    if (typeof ref !== 'string' || typeof amount !== 'string' || (outcome !== 'succeeded' && outcome !== 'failed')) return null;
    return { ref, outcome, amount };
  }

  refund(): Promise<void> {
    return Promise.resolve();
  }
}

const mock = env.PAYMENT_GATEWAY === 'mock' && env.NODE_ENV !== 'production' ? new MockPaymentGateway(env.PAYMENT_WEBHOOK_SECRET ?? randomBytes(32).toString('hex')) : null;

/** The active gateway, or null when customers cannot pay online. */
export function activeGateway(): PaymentGateway | null {
  return mock;
}

export function mockGateway(): MockPaymentGateway | null {
  return mock;
}

export function onlinePaymentMode(): 'off' | 'test' {
  return mock ? 'test' : 'off';
}
