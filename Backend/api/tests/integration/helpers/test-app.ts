import type { FastifyInstance } from 'fastify';

/**
 * Open question #32 fix — the port-collision flake.
 *
 * Root cause (reviewer's reproduction, docs/open-questions.md #32): every
 * test file calls `request(app.server)` (or `request(someVar.server)`)
 * without the app already listening. supertest's own `serverAddress()`
 * (`node_modules/supertest/lib/test.js`) checks `app.address()`; when it's
 * falsy — i.e. the server has never been told to listen — supertest itself
 * calls `app.listen(0)` with NO host argument, which binds the wildcard
 * address (`::`, all interfaces) on an ephemeral port. On macOS, if some
 * other local process (reviewer's repro: a VS Code helper process) is
 * already listening on `127.0.0.1:<that same ephemeral port>`, a request
 * routed to `127.0.0.1` can be answered by that FOREIGN process instead of
 * this test's Fastify instance — producing a malformed/unrelated response
 * (an Anthropic-API-shaped 401/404 body, a wrong status) with no connection
 * to anything this test suite did. That is the flake.
 *
 * The fix: listen ourselves, explicitly on `127.0.0.1`, BEFORE any supertest
 * call is made against this app. Once `app.address()` is truthy, supertest's
 * `serverAddress()` skips its own `.listen(0)` entirely and just reads the
 * already-bound loopback address/port — so every existing
 * `request(app.server)` / `request(someVar.server)` call site in this suite
 * keeps working completely unchanged. This helper is the ONLY change: call
 * it in place of `await app.ready();` wherever a Fastify instance is about
 * to be handed to supertest.
 */
export async function readyTestApp(app: FastifyInstance): Promise<FastifyInstance> {
  await app.ready();
  await app.listen({ port: 0, host: '127.0.0.1' });
  return app;
}
