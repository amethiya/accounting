import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { SIGNATURE_HEADER } from './billing.gateway.js';
import { completeMockCheckout, getMockCheckout, handleWebhook, type MockCheckout } from './billing.payments.js';
import { HTTP_STATUS } from '../../common/http.js';
import { escapeHtml } from '../../lib/html.js';

/**
 * T-2204: calls that arrive without a signed-in user. The webhook is trusted only through its signature, which covers the
 * exact bytes received, so this plugin (not wrapped in `fp`, hence on its own) keeps bodies as text.
 */
const refParams = z.object({ ref: z.string().regex(/^[0-9a-f]{48}$/) });
const metaOf = (request: FastifyRequest) => ({ ip: request.ip, requestId: request.id });

/** The test gateway's page, for people trying the product out. English only, no brand: a customer never sees it in production. */
function page(c: MockCheckout, ref: string): string {
  const body =
    c.status === 'pending' || c.status === 'failed'
      ? `<p>${c.status === 'failed' ? 'The payment failed. You can try again.' : 'No real money moves here.'}</p>
<form method="post" action="./${ref}/succeeded"><button>Payment succeeds</button></form>
<form method="post" action="./${ref}/failed"><button>Payment fails</button></form>`
      : `<p>${c.status === 'succeeded' ? 'Paid.' : 'The payment arrived, but the bill was no longer open.'} You can close this page and go back to the app.</p>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Test payment</title>
<h1>Test payment</h1><p>Bill ${escapeHtml(c.billNumber)}: ${escapeHtml(c.currency)} ${escapeHtml(c.amount)}</p>${body}</html>`;
}

async function sendPage(reply: FastifyReply, checkout: MockCheckout, ref: string): Promise<void> {
  await reply.header('content-security-policy', "default-src 'none'; form-action 'self'").type('text/html; charset=utf-8').send(page(checkout, ref));
}

export const billingPublicRoutes: FastifyPluginAsync = async (app) => {
  app.removeContentTypeParser('application/json');
  for (const type of ['application/json', 'application/x-www-form-urlencoded']) {
    app.addContentTypeParser(type, { parseAs: 'string', bodyLimit: 64 * 1024 }, (_request, body, done) => done(null, body));
  }

  app.post<{ Params: { gateway: string } }>(
    '/billing/webhooks/:gateway',
    { config: { public: true }, schema: { tags: ['plans'], summary: 'Payment notification from the payment service', params: z.object({ gateway: z.string().max(40) }) } },
    async (request, reply) => {
      const signature = request.headers[SIGNATURE_HEADER];
      await handleWebhook(request.params.gateway, typeof request.body === 'string' ? request.body : '', Array.isArray(signature) ? signature[0] : signature, metaOf(request));
      await reply.status(HTTP_STATUS.NO_CONTENT).send();
    },
  );

  app.get<{ Params: { ref: string } }>('/billing/mock/checkout/:ref', { config: { public: true }, schema: { hide: true, params: refParams } }, async (request, reply) => {
    await sendPage(reply, await getMockCheckout(request.params.ref), request.params.ref);
  });
  for (const outcome of ['succeeded', 'failed'] as const) {
    app.post<{ Params: { ref: string } }>(`/billing/mock/checkout/:ref/${outcome}`, { config: { public: true }, schema: { hide: true, params: refParams } }, async (request, reply) => {
      await completeMockCheckout(request.params.ref, outcome, metaOf(request));
      await reply.redirect(`../${request.params.ref}`, 303);
    });
  }
};
