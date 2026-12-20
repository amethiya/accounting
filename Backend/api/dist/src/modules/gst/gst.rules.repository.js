const toRule = (r) => ({
    key: r.key,
    effectiveFrom: r.effective_from,
    value: r.value,
    note: r.note,
    createdBy: { id: r.created_by, name: r.created_by_name },
    createdAt: r.created_at.toISOString(),
});
const SELECT_RULES = `SELECT r.key, r.effective_from::text AS effective_from, r.value, r.note, r.created_by,
       u.full_name AS created_by_name, r.created_at
  FROM gst_rules r JOIN users u ON u.id = r.created_by`;
export async function listAllRules(client) {
    const { rows } = await client.query(`${SELECT_RULES} ORDER BY r.key, r.effective_from DESC`);
    return rows.map(toRule);
}
/** The value of every key in force on `asOf` (greatest effective_from <= asOf). */
export async function resolveAll(client, asOf) {
    const { rows } = await client.query(`SELECT DISTINCT ON (key) key, value FROM gst_rules WHERE effective_from <= $1::date ORDER BY key, effective_from DESC`, [asOf]);
    return rows;
}
export async function findRuleAsOf(client, key, asOf) {
    const { rows } = await client.query(`SELECT value FROM gst_rules WHERE key = $1 AND effective_from <= $2::date ORDER BY effective_from DESC LIMIT 1`, [key, asOf]);
    return rows[0]?.value ?? null;
}
export async function ruleExists(client, key, effectiveFrom) {
    const { rowCount } = await client.query('SELECT 1 FROM gst_rules WHERE key = $1 AND effective_from = $2::date', [key, effectiveFrom]);
    return (rowCount ?? 0) > 0;
}
export async function insertRule(client, input) {
    await client.query(`INSERT INTO gst_rules (key, effective_from, value, note, created_by) VALUES ($1, $2::date, $3, $4, $5)`, [
        input.key,
        input.effectiveFrom,
        input.value,
        input.note,
        input.userId,
    ]);
}
export async function listUqcCodes(client) {
    const { rows } = await client.query('SELECT code, description, kind FROM gst_uqc_codes ORDER BY code');
    return rows;
}
//# sourceMappingURL=gst.rules.repository.js.map