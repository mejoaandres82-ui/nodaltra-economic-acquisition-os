-- NODALTRA Agro & Livestock OS: tenant-isolated production, commerce and traceability.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS saas_tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saas_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email)
);
CREATE UNIQUE INDEX IF NOT EXISTS saas_users_email_lower_idx ON saas_users (lower(email));

CREATE TABLE IF NOT EXISTS saas_memberships (
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES saas_users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('owner','admin','operator','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,user_id)
);

CREATE OR REPLACE FUNCTION nodaltra_current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION nodaltra_current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

CREATE TABLE IF NOT EXISTS producers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  legal_name text NOT NULL,
  display_name text NOT NULL,
  producer_type text NOT NULL CHECK (producer_type IN ('agricultural','livestock','mixed')),
  tax_id text,
  phone text,
  email text,
  state text NOT NULL,
  municipality text NOT NULL,
  locality text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','pending','verified','rejected')),
  notes text,
  verification_evidence_url text,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

CREATE TABLE IF NOT EXISTS production_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  producer_id uuid NOT NULL,
  name text NOT NULL,
  site_type text NOT NULL CHECK (site_type IN ('field','greenhouse','ranch','barn','apiary','packing','cold_storage','warehouse','other')),
  state text NOT NULL,
  municipality text NOT NULL,
  locality text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  elevation_m integer,
  storage_capacity numeric(14,3),
  storage_capacity_unit text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  CHECK (elevation_m IS NULL OR elevation_m BETWEEN -500 AND 9000)
);

ALTER TABLE production_sites ADD COLUMN IF NOT EXISTS elevation_m integer;
DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='production_sites_elevation_m_check') THEN
    ALTER TABLE production_sites ADD CONSTRAINT production_sites_elevation_m_check
      CHECK (elevation_m IS NULL OR elevation_m BETWEEN -500 AND 9000);
  END IF;
END $;

CREATE TABLE IF NOT EXISTS production_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  producer_id uuid NOT NULL,
  site_id uuid,
  lot_code text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  commodity text NOT NULL,
  variety_or_breed text,
  unit text NOT NULL CHECK (unit IN ('kg','ton','piece','head','liter','box','crate','dozen','hive')),
  planned_quantity numeric(14,3) CHECK (planned_quantity IS NULL OR planned_quantity >= 0),
  actual_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (actual_quantity >= 0),
  available_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
  reserved_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  expected_harvest_at date,
  harvested_at date,
  expires_at date,
  shelf_life_days integer CHECK (shelf_life_days IS NULL OR shelf_life_days >= 0),
  quality_grade smallint CHECK (quality_grade IS NULL OR quality_grade BETWEEN 1 AND 5),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','in_production','ready','harvested','stored','partially_reserved','sold','lost','closed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,lot_code),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  CHECK (reserved_quantity <= available_quantity)
);

CREATE TABLE IF NOT EXISTS livestock_batch_metrics (
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  species text NOT NULL CHECK (species IN ('bovine','porcine','ovine','caprine','poultry','turkey','bee','other')),
  output_type text NOT NULL CHECK (output_type IN ('live_animal','meat','milk','egg','honey','wool','wax','other')),
  animal_count integer CHECK (animal_count IS NULL OR animal_count >= 0),
  average_live_weight_kg numeric(10,3) CHECK (average_live_weight_kg IS NULL OR average_live_weight_kg >= 0),
  feed_cover_days numeric(8,2) CHECK (feed_cover_days IS NULL OR feed_cover_days >= 0),
  mortality_30d_pct numeric(5,2) CHECK (mortality_30d_pct IS NULL OR mortality_30d_pct BETWEEN 0 AND 100),
  next_sale_at date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,production_lot_id),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS loss_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  model_version text NOT NULL DEFAULT 'rules-v1',
  risk_score smallint NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  risk_level text NOT NULL CHECK (risk_level IN ('low','moderate','high','critical')),
  exposed_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (exposed_quantity >= 0),
  factors jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommended_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  assessed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS buyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  legal_name text NOT NULL,
  display_name text NOT NULL,
  buyer_type text NOT NULL DEFAULT 'business'
    CHECK (buyer_type IN ('processor','wholesaler','retailer','distributor','exporter','institution','other')),
  tax_id text,
  contact_name text,
  email text,
  phone text,
  state text NOT NULL,
  municipality text NOT NULL,
  destination_notes text,
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','pending','verified','rejected')),
  verification_evidence_url text,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id)
);

CREATE TABLE IF NOT EXISTS buyer_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  commodity text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  reserved_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  fulfilled_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (fulfilled_quantity >= 0),
  unit text NOT NULL CHECK (unit IN ('kg','ton','piece','head','liter','box','crate','dozen','hive')),
  minimum_quality smallint CHECK (minimum_quality IS NULL OR minimum_quality BETWEEN 1 AND 5),
  target_price_mxn numeric(14,2) CHECK (target_price_mxn IS NULL OR target_price_mxn >= 0),
  needed_from date,
  needed_until date,
  destination_state text NOT NULL,
  destination_municipality text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','matched','fulfilled','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,buyer_id) REFERENCES buyers(tenant_id,id) ON DELETE RESTRICT,
  CHECK (needed_until IS NULL OR needed_from IS NULL OR needed_until >= needed_from),
  CHECK (reserved_quantity + fulfilled_quantity <= quantity)
);

CREATE TABLE IF NOT EXISTS offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  reserved_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  unit_price_mxn numeric(14,2) NOT NULL CHECK (unit_price_mxn >= 0),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
  minimum_quality smallint CHECK (minimum_quality IS NULL OR minimum_quality BETWEEN 1 AND 5),
  available_from date,
  available_until date,
  delivery_terms text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','paused','reserved','closed','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  CHECK (reserved_quantity <= quantity),
  CHECK (available_until IS NULL OR available_from IS NULL OR available_until >= available_from)
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price_mxn numeric(14,2) NOT NULL CHECK (unit_price_mxn >= 0),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','accepted','confirmed','in_transit','delivered','cancelled','disputed')),
  delivery_due_at date,
  commercial_terms jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,offer_id) REFERENCES offers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,buyer_id) REFERENCES buyers(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  order_id uuid NOT NULL,
  carrier_name text,
  vehicle_reference text,
  origin jsonb NOT NULL DEFAULT '{}'::jsonb,
  destination jsonb NOT NULL DEFAULT '{}'::jsonb,
  planned_dispatch_at timestamptz,
  dispatched_at timestamptz,
  estimated_arrival_at timestamptz,
  delivered_at timestamptz,
  cold_chain_required boolean NOT NULL DEFAULT false,
  min_temperature_c numeric(5,2),
  max_temperature_c numeric(5,2),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','ready','dispatched','in_transit','delayed','delivered','incident','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,order_id) REFERENCES orders(tenant_id,id) ON DELETE RESTRICT,
  CHECK (min_temperature_c IS NULL OR max_temperature_c IS NULL OR min_temperature_c <= max_temperature_c)
);

CREATE TABLE IF NOT EXISTS shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  shipment_id uuid NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('ready','dispatched','checkpoint','temperature_reading','delay','incident','delivered','cancelled')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  latitude numeric(9,6),
  longitude numeric(9,6),
  temperature_c numeric(5,2),
  notes text,
  evidence_url text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,shipment_id) REFERENCES shipments(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS traceability_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  shipment_id uuid,
  event_type text NOT NULL
    CHECK (event_type IN ('lot_created','production_update','harvested','graded','stored','offer_published','reserved','packed','dispatched','temperature_excursion','received','loss_recorded','corrected')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,shipment_id) REFERENCES shipments(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS market_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_code text NOT NULL,
  source_url text NOT NULL,
  source_class text NOT NULL CHECK (source_class IN ('official_statistical','public_reference','producer_quote','buyer_quote','operator_verified')),
  commodity text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  market_name text,
  state text,
  observed_on date NOT NULL,
  price_min_mxn numeric(14,2),
  price_typical_mxn numeric(14,2),
  price_max_mxn numeric(14,2),
  unit text NOT NULL CHECK (unit IN ('kg','ton','piece','head','liter','box','crate','dozen','hive')),
  notes text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  CHECK (price_min_mxn IS NULL OR price_min_mxn >= 0),
  CHECK (price_typical_mxn IS NULL OR price_typical_mxn >= 0),
  CHECK (price_max_mxn IS NULL OR price_max_mxn >= 0),
  CHECK (price_min_mxn IS NULL OR price_max_mxn IS NULL OR price_min_mxn <= price_max_mxn)
);

CREATE TABLE IF NOT EXISTS economic_indicators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_code text NOT NULL,
  source_url text NOT NULL,
  indicator_code text NOT NULL,
  indicator_name text NOT NULL,
  period text NOT NULL,
  geography text NOT NULL DEFAULT 'MX',
  value numeric(18,6) NOT NULL,
  unit text NOT NULL,
  published_at date,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_code,indicator_code,period,geography)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS producers_tenant_name_idx ON producers(tenant_id,display_name);
CREATE INDEX IF NOT EXISTS lots_tenant_status_idx ON production_lots(tenant_id,status,expected_harvest_at);
CREATE INDEX IF NOT EXISTS lots_tenant_commodity_idx ON production_lots(tenant_id,commodity);
CREATE INDEX IF NOT EXISTS loss_lot_time_idx ON loss_assessments(tenant_id,production_lot_id,assessed_at DESC);
CREATE INDEX IF NOT EXISTS requirements_tenant_status_idx ON buyer_requirements(tenant_id,status,commodity);
CREATE INDEX IF NOT EXISTS offers_tenant_status_idx ON offers(tenant_id,status,available_from);
CREATE INDEX IF NOT EXISTS orders_tenant_status_idx ON orders(tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS shipments_tenant_status_idx ON shipments(tenant_id,status,estimated_arrival_at);
CREATE INDEX IF NOT EXISTS trace_lot_time_idx ON traceability_events(tenant_id,production_lot_id,occurred_at);
CREATE INDEX IF NOT EXISTS market_obs_lookup_idx ON market_observations(tenant_id,commodity,observed_on DESC);
CREATE INDEX IF NOT EXISTS indicators_lookup_idx ON economic_indicators(tenant_id,indicator_code,period DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'producers','production_sites','production_lots','livestock_batch_metrics','loss_assessments',
    'buyers','buyer_requirements','offers','orders','shipments','shipment_events',
    'traceability_events','market_observations','economic_indicators','audit_log'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = nodaltra_current_tenant_id()) WITH CHECK (tenant_id = nodaltra_current_tenant_id())',
      t
    );
  END LOOP;
END $$;


DO $$
BEGIN
  DROP POLICY IF EXISTS tenant_isolation ON economic_indicators;
  DROP POLICY IF EXISTS shared_or_tenant ON economic_indicators;
  CREATE POLICY shared_or_tenant ON economic_indicators
    USING (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id())
    WITH CHECK (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id());
END $$;


-- Buyer demand reservations are separate from physical stock reservations.
ALTER TABLE buyer_requirements ADD COLUMN IF NOT EXISTS reserved_quantity numeric(14,3) NOT NULL DEFAULT 0;
ALTER TABLE buyer_requirements ADD COLUMN IF NOT EXISTS fulfilled_quantity numeric(14,3) NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='buyer_requirements_reserved_fulfilled_check') THEN
    ALTER TABLE buyer_requirements ADD CONSTRAINT buyer_requirements_reserved_fulfilled_check
      CHECK (reserved_quantity >= 0 AND fulfilled_quantity >= 0 AND reserved_quantity + fulfilled_quantity <= quantity);
  END IF;
END $$;
