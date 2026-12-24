import type { PackageType, PackingBoxInput, PackingBoxView } from '@books/shared';
import type { PoolClient } from 'pg';

/** Data access for packing lists. Every query filters `company_id` on top of forced RLS. */

export interface PackingListRow {
  id: string;
  version: number;
  notes: string | null;
}

export async function findList(client: PoolClient, companyId: string, documentId: string): Promise<PackingListRow | null> {
  const { rows } = await client.query<PackingListRow>(`SELECT id, version, notes FROM sales_packing_lists WHERE company_id = $1 AND document_id = $2`, [companyId, documentId]);
  return rows[0] ?? null;
}

export async function listBoxes(client: PoolClient, companyId: string, listId: string): Promise<PackingBoxView[]> {
  const { rows } = await client.query<Omit<PackingBoxView, 'packageType'> & { packageType: PackageType }>(
    `SELECT b.box_from AS "boxFrom", b.box_to AS "boxTo", b.package_type AS "packageType",
            trim_scale(b.length_cm)::text AS "lengthCm", trim_scale(b.width_cm)::text AS "widthCm", trim_scale(b.height_cm)::text AS "heightCm",
            trim_scale(b.net_weight_kg)::text AS "netWeightKg", trim_scale(b.gross_weight_kg)::text AS "grossWeightKg", b.marks,
            (SELECT COALESCE(jsonb_agg(jsonb_build_object('lineId', i.document_line_id, 'quantity', trim_scale(i.quantity)::text) ORDER BY l.line_no), '[]'::jsonb)
               FROM sales_packing_box_items i
               JOIN sales_document_lines l ON l.company_id = i.company_id AND l.id = i.document_line_id
              WHERE i.company_id = b.company_id AND i.box_id = b.id) AS items
       FROM sales_packing_boxes b
      WHERE b.company_id = $1 AND b.packing_list_id = $2
      ORDER BY b.box_from`,
    [companyId, listId],
  );
  return rows;
}

/** Creates the list or moves it to its next version; the caller holds the document's row lock. */
export async function saveList(client: PoolClient, companyId: string, documentId: string, notes: string | null, userId: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sales_packing_lists (company_id, document_id, notes, created_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, document_id)
     DO UPDATE SET notes = EXCLUDED.notes, version = sales_packing_lists.version + 1, updated_by = $4, updated_at = now()
     RETURNING id`,
    [companyId, documentId, notes, userId],
  );
  return rows[0]!.id;
}

/** Replaces every box of the list, in two statements however many boxes there are. */
export async function replaceBoxes(client: PoolClient, companyId: string, listId: string, boxes: PackingBoxInput[]): Promise<void> {
  await client.query(`DELETE FROM sales_packing_boxes WHERE company_id = $1 AND packing_list_id = $2`, [companyId, listId]);
  const { rows } = await client.query<{ id: string; box_from: number }>(
    `INSERT INTO sales_packing_boxes (company_id, packing_list_id, box_from, box_to, package_type, length_cm, width_cm, height_cm, net_weight_kg, gross_weight_kg, marks)
     SELECT $1, $2, r."boxFrom", r."boxTo", r."packageType", r."lengthCm", r."widthCm", r."heightCm", r."netWeightKg", r."grossWeightKg", NULLIF(r.marks, '')
       FROM jsonb_to_recordset($3::jsonb) AS r("boxFrom" int, "boxTo" int, "packageType" text, "lengthCm" numeric, "widthCm" numeric, "heightCm" numeric,
                                               "netWeightKg" numeric, "grossWeightKg" numeric, marks text)
     RETURNING id, box_from`,
    [companyId, listId, JSON.stringify(boxes)],
  );
  const idOf = new Map(rows.map((r) => [r.box_from, r.id]));
  const items = boxes.flatMap((b) => b.items.map((i) => ({ box: idOf.get(b.boxFrom), line: i.lineId, quantity: i.quantity })));
  await client.query(
    `INSERT INTO sales_packing_box_items (company_id, box_id, document_line_id, quantity)
     SELECT $1, r.box, r.line, r.quantity FROM jsonb_to_recordset($2::jsonb) AS r(box uuid, line uuid, quantity numeric)`,
    [companyId, JSON.stringify(items)],
  );
}
