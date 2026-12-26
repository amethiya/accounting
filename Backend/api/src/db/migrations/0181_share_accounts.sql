-- Shares: what is held, and every purchase, sale, bonus, split and dividend. Matching of sales to purchases is worked out, never stored.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE share_scrips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  symbol text,
  isin text,
  kind text NOT NULL CHECK (kind IN ('listed', 'equity_fund', 'unlisted', 'other')),
  long_term_months integer NOT NULL CHECK (long_term_months BETWEEN 1 AND 120),
  price numeric(18,4) CHECK (price > 0),
  price_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((price IS NULL) = (price_date IS NULL)),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE share_scrips ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE share_scrips FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY share_scrips_tenant ON share_scrips USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON share_scrips TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON share_scrips FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX share_scrips_name_uq ON share_scrips (company_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX share_scrips_isin_uq ON share_scrips (company_id, isin) WHERE isin IS NOT NULL;
--> statement-breakpoint
CREATE TABLE share_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  code text NOT NULL,
  scrip_id uuid NOT NULL,
  portfolio text NOT NULL CHECK (portfolio IN ('investment', 'trading')),
  kind text NOT NULL CHECK (kind IN ('opening', 'buy', 'sell', 'intraday', 'bonus', 'split', 'dividend')),
  date date NOT NULL,
  quantity numeric(18,4) CHECK (quantity > 0),
  rate numeric(18,4) CHECK (rate > 0),
  sell_rate numeric(18,4) CHECK (sell_rate > 0),
  split_from integer CHECK (split_from > 0),
  split_to integer CHECK (split_to > 0),
  amount numeric(18,2) CHECK (amount >= 0),
  charges numeric(18,2) NOT NULL DEFAULT 0 CHECK (charges >= 0),
  stt numeric(18,2) NOT NULL DEFAULT 0 CHECK (stt >= 0),
  tds numeric(18,2) NOT NULL DEFAULT 0 CHECK (tds >= 0),
  broker_id uuid,
  money_ledger_id uuid,
  voucher_id uuid,
  reference text,
  note text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  void_reason text,
  UNIQUE (company_id, code),
  CHECK (broker_id IS NULL OR money_ledger_id IS NULL),
  CHECK ((kind IN ('split', 'dividend')) = (quantity IS NULL)),
  CHECK ((kind = 'split') = (split_from IS NOT NULL AND split_to IS NOT NULL)),
  CHECK ((kind = 'intraday') = (sell_rate IS NOT NULL)),
  FOREIGN KEY (company_id, scrip_id) REFERENCES share_scrips (company_id, id),
  FOREIGN KEY (company_id, broker_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, money_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE share_trades ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE share_trades FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY share_trades_tenant ON share_trades USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON share_trades TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON share_trades FROM books_app;
--> statement-breakpoint
CREATE INDEX share_trades_scrip_idx ON share_trades (company_id, scrip_id, portfolio, date) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX share_trades_date_idx ON share_trades (company_id, date DESC);
