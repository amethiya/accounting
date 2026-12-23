-- 0080_whatsapp_papers: papers a customer sends to the WhatsApp number.
--
--   * customer_uploads.source: sent in the app, or by WhatsApp.
--   * whatsapp_messages: one row per message received, so a repeated delivery is never saved twice and a stopped server picks
--     up where it was. The sender's number and words are cleared once a message is dealt with. Platform only: a message
--     belongs to nobody until its sender is known.
--> statement-breakpoint
ALTER TABLE customer_uploads ADD COLUMN source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'whatsapp'));
--> statement-breakpoint
CREATE TABLE whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id text NOT NULL UNIQUE CHECK (char_length(provider_id) BETWEEN 1 AND 300),
  from_mobile text,
  type text NOT NULL CHECK (type IN ('file', 'text', 'other')),
  body text CHECK (body IS NULL OR char_length(body) <= 1000),
  media_id text,
  file_name text,
  -- received: not dealt with yet. saved: became a paper (upload_id). duplicate: that file was already here. asked: waiting for
  -- the sender to say which company. done: words that were understood. refused: a file that cannot be kept. ignored: nothing
  -- to do, or the sender has no login. failed: the file could not be fetched.
  state text NOT NULL DEFAULT 'received' CHECK (state IN ('received', 'saved', 'duplicate', 'asked', 'done', 'refused', 'ignored', 'failed')),
  user_id uuid REFERENCES users(id),
  company_id uuid REFERENCES companies(id) ON DELETE RESTRICT,
  upload_id uuid,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, upload_id) REFERENCES customer_uploads(company_id, id),
  CHECK ((state IN ('saved', 'duplicate')) <= (company_id IS NOT NULL AND user_id IS NOT NULL)),
  CHECK (state = 'saved' OR upload_id IS NULL)
);
--> statement-breakpoint
CREATE INDEX whatsapp_messages_user_idx ON whatsapp_messages (user_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX whatsapp_messages_received_idx ON whatsapp_messages (created_at) WHERE state = 'received';
--> statement-breakpoint
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE whatsapp_messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY whatsapp_messages_platform ON whatsapp_messages USING (app_is_platform_scope()) WITH CHECK (app_is_platform_scope());
