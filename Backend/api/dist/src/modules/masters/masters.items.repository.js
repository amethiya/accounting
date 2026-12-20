function mapRow(row) {
    return {
        id: row.id,
        status: row.status,
        isSystem: row.is_system,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
        name: row.name,
        code: row.code,
        itemType: row.item_type,
        unit: row.unit,
        hsnCode: row.hsn_code,
        taxRateId: row.tax_rate_id,
        saleRate: row.sale_rate,
        purchaseRate: row.purchase_rate,
        openingStock: row.opening_stock,
        openingStockRate: row.opening_stock_rate,
        reorderLevel: row.reorder_level,
    };
}
const COLUMNS = `id, status, is_system, created_at, updated_at, name, code, item_type, unit, hsn_code,
  tax_rate_id, sale_rate, purchase_rate, opening_stock, opening_stock_rate, reorder_level`;
export async function listItems(client, filter) {
    const conditions = ['company_id = $1'];
    const params = [filter.companyId];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace('?', `$${params.length}`));
    };
    if (filter.status !== 'all')
        add('status = ?', filter.status);
    if (filter.search) {
        params.push(`%${filter.search}%`);
        const p = params.length;
        conditions.push(`(name ILIKE $${p} OR code ILIKE $${p} OR hsn_code ILIKE $${p})`);
    }
    if (filter.itemType)
        add('item_type = ?', filter.itemType);
    if (filter.taxRateId)
        add('tax_rate_id = ?', filter.taxRateId);
    const where = `WHERE ${conditions.join(' AND ')}`;
    const totalResult = await client.query(`SELECT COUNT(*)::text AS count FROM items ${where}`, params);
    const rowsResult = await client.query(`SELECT ${COLUMNS} FROM items ${where}
     ORDER BY ${filter.sortColumn} ${filter.sortDir}, id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filter.pageSize, (filter.page - 1) * filter.pageSize]);
    return { rows: rowsResult.rows.map(mapRow), total: Number(totalResult.rows[0]?.count ?? '0') };
}
export async function findItemById(client, companyId, id) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM items WHERE id = $1 AND company_id = $2`, [id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
/** T-1203: every goods item (all statuses) of the company, optionally name/code-searched, in name order. */
export async function listGoodsItems(client, companyId, search) {
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM items
      WHERE company_id = $1 AND item_type = 'goods' AND ($2::text IS NULL OR name ILIKE $2 OR code ILIKE $2)
      ORDER BY lower(name), id`, [companyId, search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : null]);
    return rows.map(mapRow);
}
/** Batched read for the stock module (T-1201): the given ids that exist in this company. */
export async function findItemsByIds(client, companyId, ids) {
    if (ids.length === 0)
        return [];
    const { rows } = await client.query(`SELECT ${COLUMNS} FROM items WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
    return rows.map(mapRow);
}
export async function insertItem(client, input) {
    const { rows } = await client.query(`INSERT INTO items (company_id, name, code, item_type, unit, hsn_code, tax_rate_id, sale_rate, purchase_rate,
       opening_stock, opening_stock_rate, reorder_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING ${COLUMNS}`, [
        input.companyId,
        input.name,
        input.code,
        input.itemType,
        input.unit,
        input.hsnCode,
        input.taxRateId,
        input.saleRate,
        input.purchaseRate,
        input.openingStock,
        input.openingStockRate,
        input.reorderLevel,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('insertItem: INSERT ... RETURNING produced no row.');
    return mapRow(row);
}
export async function updateItem(client, companyId, id, patch) {
    const sets = [];
    const values = [];
    let i = 1;
    const assign = (column, value) => {
        sets.push(`${column} = $${i}`);
        values.push(value);
        i += 1;
    };
    if (patch.name !== undefined)
        assign('name', patch.name);
    if (patch.code !== undefined)
        assign('code', patch.code);
    if (patch.itemType !== undefined)
        assign('item_type', patch.itemType);
    if (patch.unit !== undefined)
        assign('unit', patch.unit);
    if (patch.hsnCode !== undefined)
        assign('hsn_code', patch.hsnCode);
    if (patch.taxRateId !== undefined)
        assign('tax_rate_id', patch.taxRateId);
    if (patch.saleRate !== undefined)
        assign('sale_rate', patch.saleRate);
    if (patch.purchaseRate !== undefined)
        assign('purchase_rate', patch.purchaseRate);
    if (patch.openingStock !== undefined)
        assign('opening_stock', patch.openingStock);
    if (patch.openingStockRate !== undefined)
        assign('opening_stock_rate', patch.openingStockRate);
    if (patch.reorderLevel !== undefined)
        assign('reorder_level', patch.reorderLevel);
    if (sets.length === 0)
        return findItemById(client, companyId, id);
    sets.push('updated_at = now()');
    values.push(id, companyId);
    const { rows } = await client.query(`UPDATE items SET ${sets.join(', ')} WHERE id = $${i} AND company_id = $${i + 1} RETURNING ${COLUMNS}`, values);
    return rows[0] ? mapRow(rows[0]) : null;
}
export async function updateItemStatus(client, companyId, id, status) {
    const { rows } = await client.query(`UPDATE items SET status = $1, updated_at = now() WHERE id = $2 AND company_id = $3 RETURNING ${COLUMNS}`, [status, id, companyId]);
    return rows[0] ? mapRow(rows[0]) : null;
}
//# sourceMappingURL=masters.items.repository.js.map