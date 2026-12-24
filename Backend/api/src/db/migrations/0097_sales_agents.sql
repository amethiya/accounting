-- 0097_sales_agents: agents and brokers who bring sales.
--
--   * sales_agents: the company's agents, each with an optional usual commission percent
--   * sales_documents.agent_id and agent_commission_percent (the rate agreed for this sale, kept with the document)
--   * sales_documents_guard(): the agent, and only the agent, may still change on an issued or posted document
--   * forced RLS
--
-- Commission is worked out by the report and never posted to the books.
-- Reversible: see 0097_sales_agents.down.sql.

CREATE TABLE sales_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  phone text CHECK (length(phone) <= 20),
  email text CHECK (length(email) <= 254),
  commission_percent numeric(18,4) NOT NULL DEFAULT 0 CHECK (commission_percent BETWEEN 0 AND 100),
  notes text CHECK (length(notes) <= 500),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX sales_agents_name_key ON sales_agents (company_id, lower(btrim(name)));
--> statement-breakpoint

REVOKE DELETE ON sales_agents FROM books_app;
--> statement-breakpoint
ALTER TABLE sales_agents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sales_agents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sales_agents_tenant_isolation ON sales_agents
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE sales_documents
  ADD COLUMN agent_id uuid,
  ADD COLUMN agent_commission_percent numeric(18,4) CHECK (agent_commission_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT sales_documents_agent_fk FOREIGN KEY (company_id, agent_id) REFERENCES sales_agents (company_id, id),
  ADD CONSTRAINT sales_documents_agent_rate_check CHECK ((agent_id IS NULL) = (agent_commission_percent IS NULL));
--> statement-breakpoint
CREATE INDEX sales_documents_agent_idx ON sales_documents (company_id, agent_id, date) WHERE agent_id IS NOT NULL;
--> statement-breakpoint

-- The 0086 guard, with one addition: agent_id and agent_commission_percent.
CREATE OR REPLACE FUNCTION sales_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason','withdrawn'];
  v_agent_cols text[] := ARRAY['agent_id','agent_commission_percent','version','updated_by','updated_at'];
  v_issued_cols text[] := ARRAY['agent_id','agent_commission_percent','quotation_outcome','closed_at','closed_by','close_reason','version','updated_by','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.doc_type <> OLD.doc_type THEN
    RAISE EXCEPTION 'id, company_id and doc_type of a sales document never change' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'sales document version cannot decrease' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'a document number never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_key IS NOT NULL AND NEW.series_key IS DISTINCT FROM OLD.series_key THEN
    RAISE EXCEPTION 'series_key never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_seq IS NOT NULL AND NEW.series_seq IS DISTINCT FROM OLD.series_seq THEN
    RAISE EXCEPTION 'series_seq never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.financial_year_id IS NOT NULL AND NEW.financial_year_id IS DISTINCT FROM OLD.financial_year_id THEN
    RAISE EXCEPTION 'financial_year_id never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % sales document is final', OLD.status USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('issued', 'posted') THEN
    IF NEW.status = 'voided' THEN
      IF (to_jsonb(NEW) - v_status_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_status_cols) THEN
        RAISE EXCEPTION 'a % document can only be voided, not edited', OLD.status USING ERRCODE = 'BKS01';
      END IF;
    ELSIF NEW.status = OLD.status AND OLD.status = 'issued' THEN
      IF (to_jsonb(NEW) - v_issued_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_issued_cols) THEN
        RAISE EXCEPTION 'an issued document cannot be edited, only closed or given an outcome' USING ERRCODE = 'BKS01';
      END IF;
    ELSIF NEW.status = OLD.status AND (to_jsonb(NEW) - v_agent_cols) IS NOT DISTINCT FROM (to_jsonb(OLD) - v_agent_cols) THEN
      -- A posted document may still be told who brought the sale: the agent is not on the bill and posts nothing.
      RETURN NEW;
    ELSE
      RAISE EXCEPTION 'a % document can only be voided', OLD.status USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
