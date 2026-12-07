CREATE TABLE IF NOT EXISTS commerce_suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  website text,
  category text NOT NULL,
  public_email text,
  public_phone text,
  address text,
  source text NOT NULL DEFAULT 'operator',
  source_url text,
  source_checked_at timestamptz,
  public_claims text,
  qualification jsonb NOT NULL DEFAULT '{}'::jsonb,
  qualification_status text NOT NULL DEFAULT 'research_only'
    CHECK (qualification_status IN ('research_only','contacted','responding','due_diligence','approved_pending_test_order','approved','rejected')),
  test_order_passed boolean NOT NULL DEFAULT false,
  next_action text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS commerce_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES commerce_suppliers(id) ON DELETE RESTRICT,
  sku text,
  product_name text NOT NULL,
  category text NOT NULL,
  sale_price_mxn numeric(12,2),
  supplier_cost_mxn numeric(12,2),
  shipping_cost_mxn numeric(12,2),
  payment_fee_mxn numeric(12,2),
  expected_returns_cost_mxn numeric(12,2),
  other_variable_cost_mxn numeric(12,2),
  demand_evidence smallint CHECK (demand_evidence BETWEEN 0 AND 5),
  supplier_reliability smallint CHECK (supplier_reliability BETWEEN 0 AND 5),
  content_demonstrability smallint CHECK (content_demonstrability BETWEEN 0 AND 5),
  differentiation smallint CHECK (differentiation BETWEEN 0 AND 5),
  delivery_reliability smallint CHECK (delivery_reliability BETWEEN 0 AND 5),
  return_risk smallint CHECK (return_risk BETWEEN 0 AND 5),
  competitive_position smallint CHECK (competitive_position BETWEEN 0 AND 5),
  repeat_purchase_potential smallint CHECK (repeat_purchase_potential BETWEEN 0 AND 5),
  direct_ship_confirmed boolean NOT NULL DEFAULT false,
  stock_check_verified boolean NOT NULL DEFAULT false,
  returns_policy_verified boolean NOT NULL DEFAULT false,
  delivery_days_evidence integer CHECK (delivery_days_evidence IS NULL OR delivery_days_evidence >= 0),
  score smallint CHECK (score BETWEEN 0 AND 100),
  hard_stops jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommendation text NOT NULL DEFAULT 'do_not_publish'
    CHECK (recommendation IN ('do_not_publish','pilot_candidate')),
  status text NOT NULL DEFAULT 'research_only'
    CHECK (status IN ('research_only','screened','pilot_candidate','rejected','published','paused')),
  evidence_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS commerce_suppliers_status_idx ON commerce_suppliers(qualification_status);
CREATE INDEX IF NOT EXISTS commerce_suppliers_category_idx ON commerce_suppliers(category);
CREATE INDEX IF NOT EXISTS commerce_products_supplier_idx ON commerce_products(supplier_id);
CREATE INDEX IF NOT EXISTS commerce_products_status_idx ON commerce_products(status);
