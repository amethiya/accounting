import type { BillingCheckoutResponse } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import { activeGateway, mockGateway, type PaymentEvent } from './billing.gateway.js';
import * as repo from './billing.repository.js';
import { settleBill } from './billing.service.js';
import { PLATFORM, type BillingCtx, type Subject } from './billing.types.js';
import { asPlatform } from './subscriptions.scope.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { pool } from '../../db/client.js';
import { recordOnAcrossScopes } from '../audit/audit.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/** T-2204: paying a bill online. A bill becomes paid only through a verified notification, never because a browser came back. */

export async function startCheckout(ctx: BillingCtx, subject: Subject, billId: string): Promise<BillingCheckoutResponse> {
  return asPlatform(ctx.client, async () => {
    const bill = await repo.findBill(ctx.client, billId);
    if (!bill || bill.subject_type !== subject.type || bill.subject_id !== subject.id) throw new AppError('BILLING_INVOICE_NOT_FOUND');
    if (bill.status !== 'open') throw new AppError('BILLING_INVOICE_STATE_INVALID', { status: bill.status });
    const gateway = activeGateway();
    // A partner collects from its own clients itself: the platform's gateway would pay the wrong party.
    if (!gateway || bill.issuer_type !== 'platform') throw new AppError('BILLING_ONLINE_PAYMENT_OFF');
    const checkout = await gateway.createCheckout({ amount: bill.payable, currency: bill.currency, billNumber: bill.number });
    await repo.insertAttempt(ctx.client, { billId, gateway: gateway.name, ref: checkout.ref, amount: bill.payable, userId: ctx.actor.userId });
    return { checkoutUrl: checkout.url };
  });
}

/** No request scope exists on these public calls, so each opens its own platform transaction. */
async function platformTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Gateways repeat notifications: the same one again changes nothing and is answered with success. */
async function applyEvent(client: PoolClient, gateway: string, event: PaymentEvent, meta: { ip: string; requestId: string }): Promise<void> {
  const attempt = await repo.findAttempt(client, gateway, event.ref, true);
  if (!attempt) throw new AppError('BILLING_WEBHOOK_INVALID');
  if (attempt.status === 'succeeded' || attempt.status === 'unapplied') return;
  if (event.outcome === 'failed') {
    await repo.setAttemptStatus(client, attempt.id, 'failed', event);
    return;
  }
  const ctx: BillingCtx = { client, issuer: PLATFORM, actor: { userId: null, ip: meta.ip, requestId: meta.requestId } };
  const amountMatches = /^\d{1,15}(\.\d{1,2})?$/.test(event.amount) && new Decimal(event.amount).equals(attempt.amount);
  const paid = amountMatches ? await settleBill(ctx, attempt.billing_invoice_id, { paidOn: await repo.today(client), via: 'gateway', reference: event.ref }) : null;
  await repo.setAttemptStatus(client, attempt.id, paid ? 'succeeded' : 'unapplied', event);
  if (paid) return;
  // Paid twice, paid after the bill was cancelled, or a different amount: the money is real, so a person has to look at it.
  await recordOnAcrossScopes(
    client,
    {
      action: AUDIT_ACTIONS.BILLING_PAYMENT_UNAPPLIED,
      scopeType: 'platform',
      scopeId: null,
      entityType: 'billing_invoice',
      entityId: attempt.billing_invoice_id,
      summary: { gateway, reference: event.ref, amount: event.amount, expected: attempt.amount },
    },
    { ip: meta.ip, requestId: meta.requestId },
  );
}

export async function handleWebhook(gatewayName: string, rawBody: string, signature: string | undefined, meta: { ip: string; requestId: string }): Promise<void> {
  const gateway = activeGateway();
  const event = gateway && gateway.name === gatewayName ? gateway.verifyWebhook(rawBody, signature) : null;
  if (!event) throw new AppError('BILLING_WEBHOOK_INVALID');
  await platformTransaction((client) => applyEvent(client, gatewayName, event, meta));
}

// ----------------------------------------------------------------- test gateway

export interface MockCheckout {
  billNumber: string;
  amount: string;
  currency: string;
  status: repo.AttemptRow['status'];
}

export async function getMockCheckout(ref: string): Promise<MockCheckout> {
  if (!mockGateway()) throw new AppError('BILLING_ONLINE_PAYMENT_OFF');
  return platformTransaction(async (client) => {
    const attempt = await repo.findAttempt(client, 'mock', ref);
    const bill = attempt ? await repo.findBill(client, attempt.billing_invoice_id) : null;
    if (!attempt || !bill) throw new AppError('BILLING_INVOICE_NOT_FOUND');
    return { billNumber: bill.number, amount: attempt.amount, currency: bill.currency, status: attempt.status };
  });
}

/** Presses the button: sends ourselves the same signed notification a real service would send. */
export async function completeMockCheckout(ref: string, outcome: PaymentEvent['outcome'], meta: { ip: string; requestId: string }): Promise<MockCheckout> {
  const gateway = mockGateway();
  const { amount } = await getMockCheckout(ref);
  const body = JSON.stringify({ ref, outcome, amount });
  await handleWebhook('mock', body, gateway!.sign(body), meta);
  return getMockCheckout(ref);
}
