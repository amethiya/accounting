-- Down migration for 0077_customer_portal.sql. The stored files under `portal/` are left on disk.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0077_customer_portal.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700077"
CREATE OR REPLACE VIEW company_files_index WITH (security_invoker = true) AS
  SELECT 'store'::text AS source, f.id, f.company_id, f.folder, f.storage_key, f.file_name, f.content_type, f.size_bytes,
         f.note, f.uploaded_by, f.uploaded_via_type::text AS via_type, f.uploaded_via_id AS via_id, f.created_at,
         NULL::text AS parent_type, NULL::uuid AS parent_id, NULL::text AS parent_label,
         false AS internal, NULL::text AS link_type
    FROM document_files f
   WHERE f.deleted_at IS NULL
  UNION ALL
  SELECT 'purchase', a.id, a.company_id, 'purchase_papers', a.storage_key, a.file_name, a.content_type, a.size_bytes,
         NULL, a.uploaded_by, NULL, NULL, a.created_at,
         d.doc_type::text, d.id, concat_ws(' · ', d.supplier_name, coalesce(d.supplier_bill_number, d.number)),
         false, NULL
    FROM purchase_attachments a
    JOIN purchase_documents d ON d.company_id = a.company_id AND d.id = a.document_id
   WHERE a.deleted_at IS NULL
  UNION ALL
  SELECT 'expense', r.id, r.company_id, 'expense_receipts', r.storage_key, r.file_name, r.content_type, r.size_bytes,
         NULL, r.uploaded_by, NULL, NULL, r.created_at,
         CASE WHEN e.id IS NULL THEN 'expense_receipt' ELSE 'expense' END, coalesce(e.id, r.id),
         nullif(concat_ws(' · ', coalesce(e.vendor_name, e.vendor_snapshot_name), e.number), ''),
         false, NULL
    FROM expense_receipts r
    LEFT JOIN expenses e ON e.company_id = r.company_id AND e.id = r.expense_id
   WHERE r.deleted_at IS NULL
  UNION ALL
  SELECT 'statement', s.id, s.company_id, 'bank_statements', s.file_key, s.original_filename,
         CASE s.file_type::text
           WHEN 'pdf' THEN 'application/pdf'
           WHEN 'xlsx' THEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
           WHEN 'xls' THEN 'application/vnd.ms-excel'
           WHEN 'csv' THEN 'text/csv'
           ELSE 'application/octet-stream'
         END,
         s.file_size_bytes, NULL, s.uploaded_by, NULL, NULL, s.created_at,
         'statement_upload', s.id, b.name,
         false, NULL
    FROM statement_uploads s
    LEFT JOIN bank_accounts b ON b.company_id = s.company_id AND b.id = s.bank_account_id
   WHERE s.status <> 'discarded' AND s.file_purged_at IS NULL
  UNION ALL
  SELECT 'gst', g.id, g.company_id, 'gst_2b', g.storage_key, g.file_name,
         CASE g.source_format WHEN 'json' THEN 'application/json' ELSE 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' END,
         g.size_bytes, NULL, g.uploaded_by, NULL, NULL, g.created_at,
         'gst_2b_upload', g.id, g.period,
         false, NULL
    FROM gst_2b_uploads g
   WHERE g.discarded_at IS NULL
  UNION ALL
  SELECT 'request', c.id, c.company_id, 'request_files', c.storage_key, c.file_name, c.content_type, c.size_bytes,
         NULL, c.uploaded_by, m.author_via_type::text, m.author_via_id, c.created_at,
         'client_request', q.id, 'REQ-' || q.seq || ' · ' || q.title,
         m.visibility = 'internal', q.link_type
    FROM client_request_files c
    JOIN client_request_messages m ON m.company_id = c.company_id AND m.id = c.message_id
    JOIN client_requests q ON q.company_id = c.company_id AND q.id = c.request_id
   WHERE c.deleted_at IS NULL AND c.file_purged_at IS NULL;
DROP TABLE IF EXISTS customer_uploads;
DROP TABLE IF EXISTS portal_logins;
ALTER TABLE ca_firm_clients DROP COLUMN IF EXISTS size;
ALTER TABLE users DROP COLUMN IF EXISTS password_expires_at;
