import type { PoolClient } from 'pg';

/**
 * Runs `fn` with platform reach and restores the caller's scope, inside the caller's transaction. Used where a customer
 * acts on its own subscription: its session may read the billing rows but must never write them directly (migration
 * 0044), so the service checks who owns the row and then writes it here.
 */
export async function asPlatform<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  const { rows } = await client.query<{ scope: string }>("SELECT coalesce(current_setting('app.scope_type', true), '') AS scope");
  const restore = () => client.query("SELECT set_config('app.scope_type', $1, true)", [rows[0]?.scope ?? '']);
  await client.query("SELECT set_config('app.scope_type', 'platform', true)");
  let result: T;
  try {
    result = await fn();
  } catch (err) {
    // After a database error the transaction is aborted and this fails too; the rollback then discards the wider scope.
    await restore().catch(() => undefined);
    throw err;
  }
  await restore();
  return result;
}
