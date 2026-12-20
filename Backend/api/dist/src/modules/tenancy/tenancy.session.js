const EMPTY_VARS = { userId: null, scopeType: null, companyId: null, partnerId: null, caFirmId: null };
/**
 * Applies `set_config(..., true)` for each of the five variables on the
 * given client. Must be called inside an open transaction (`BEGIN` already
 * issued) — with `is_local = true` outside a transaction, Postgres wraps the
 * single statement in its own implicit transaction that ends immediately
 * after, so the value would never be visible to a later statement.
 */
export async function setSessionVars(client, vars) {
    await client.query('SELECT set_config($1, $2, true)', ['app.user_id', vars.userId ?? '']);
    await client.query('SELECT set_config($1, $2, true)', ['app.scope_type', vars.scopeType ?? '']);
    await client.query('SELECT set_config($1, $2, true)', ['app.company_id', vars.companyId ?? '']);
    await client.query('SELECT set_config($1, $2, true)', ['app.partner_id', vars.partnerId ?? '']);
    await client.query('SELECT set_config($1, $2, true)', ['app.ca_firm_id', vars.caFirmId ?? '']);
}
/** Explicit belt-and-braces reset, used before a client goes back to the pool. */
export async function resetSessionVars(client) {
    await setSessionVars(client, EMPTY_VARS);
}
//# sourceMappingURL=tenancy.session.js.map