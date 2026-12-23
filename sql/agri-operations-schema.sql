-- Operational lifecycle extensions for NODALTRA Agro & Livestock OS.
-- Each row belongs to one tenant. No external official record is represented as issued by NODALTRA.

CREATE TABLE IF NOT EXISTS field_seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  producer_id uuid NOT NULL,
  site_id uuid NOT NULL,
  season_code text NOT NULL,
  crop text NOT NULL,
  variety text,
  cycle text CHECK (cycle IS NULL OR cycle IN ('autumn_winter','spring_summer','perennial','protected')),
  production_system text NOT NULL DEFAULT 'open_field'
    CHECK (production_system IN ('open_field','greenhouse','shade_house','hydroponic','orchard','other')),
  area_hectares numeric(14,4) NOT NULL CHECK (area_hectares > 0),
  irrigation_method text CHECK (irrigation_method IS NULL OR irrigation_method IN ('rainfed','gravity','drip','sprinkler','micro_sprinkler','other')),
  soil_type text,
  planted_at date,
  expected_harvest_start date,
  expected_harvest_end date,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned','planted','growing','harvesting','closed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,site_id,season_code,crop),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  CHECK (expected_harvest_end IS NULL OR expected_harvest_start IS NULL OR expected_harvest_end >= expected_harvest_start)
);

CREATE TABLE IF NOT EXISTS field_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  season_id uuid NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  observation_type text NOT NULL CHECK (observation_type IN ('weather','soil','irrigation','pest','disease_symptom','crop_condition','other')),
  rainfall_mm numeric(10,2) CHECK (rainfall_mm IS NULL OR rainfall_mm >= 0),
  min_temperature_c numeric(6,2),
  max_temperature_c numeric(6,2),
  soil_moisture_pct numeric(5,2) CHECK (soil_moisture_pct IS NULL OR soil_moisture_pct BETWEEN 0 AND 100),
  irrigation_volume_m3 numeric(14,3) CHECK (irrigation_volume_m3 IS NULL OR irrigation_volume_m3 >= 0),
  pest_or_symptom text,
  severity smallint CHECK (severity IS NULL OR severity BETWEEN 0 AND 5),
  affected_area_pct numeric(5,2) CHECK (affected_area_pct IS NULL OR affected_area_pct BETWEEN 0 AND 100),
  source_class text NOT NULL DEFAULT 'operator_report'
    CHECK (source_class IN ('operator_report','producer_sensor','official_weather','verified_provider')),
  source_url text,
  evidence_url text,
  notes text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE CASCADE,
  CHECK (min_temperature_c IS NULL OR max_temperature_c IS NULL OR min_temperature_c <= max_temperature_c)
);

CREATE TABLE IF NOT EXISTS input_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('seed','fertilizer','soil_amendment','crop_protection','feed','veterinary','fuel','packaging','other')),
  unit text NOT NULL,
  active_ingredient text,
  registration_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,name,category)
);

CREATE TABLE IF NOT EXISTS input_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  producer_id uuid NOT NULL,
  site_id uuid,
  input_id uuid NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('purchase','application','feed_consumption','adjustment','return')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_cost_mxn numeric(14,4) CHECK (unit_cost_mxn IS NULL OR unit_cost_mxn >= 0),
  total_cost_mxn numeric(14,2) CHECK (total_cost_mxn IS NULL OR total_cost_mxn >= 0),
  supplier_name text,
  supplier_document_ref text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  season_id uuid,
  production_lot_id uuid,
  applied_area_hectares numeric(14,4) CHECK (applied_area_hectares IS NULL OR applied_area_hectares >= 0),
  dosage text,
  reentry_interval_hours integer CHECK (reentry_interval_hours IS NULL OR reentry_interval_hours >= 0),
  preharvest_interval_days integer CHECK (preharvest_interval_days IS NULL OR preharvest_interval_days >= 0),
  notes text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,input_id) REFERENCES input_catalog(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS harvest_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  season_id uuid,
  harvested_at timestamptz NOT NULL DEFAULT now(),
  gross_quantity numeric(14,3) NOT NULL CHECK (gross_quantity >= 0),
  saleable_quantity numeric(14,3) NOT NULL CHECK (saleable_quantity >= 0),
  rejected_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  lost_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (lost_quantity >= 0),
  unit text NOT NULL,
  harvest_method text,
  crew_size integer CHECK (crew_size IS NULL OR crew_size >= 0),
  labour_cost_mxn numeric(14,2) CHECK (labour_cost_mxn IS NULL OR labour_cost_mxn >= 0),
  evidence_url text,
  notes text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,id),
  CHECK (saleable_quantity + rejected_quantity + lost_quantity = gross_quantity)
);

CREATE TABLE IF NOT EXISTS loss_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  harvest_event_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  stage text NOT NULL CHECK (stage IN ('preharvest','harvest','on_farm_handling','packing','storage','transport','processing','buyer_rejection')),
  cause_category text NOT NULL CHECK (cause_category IN ('weather','pest','disease','water','labour','handling','quality','storage','transport','market','theft','other')),
  cause_detail text NOT NULL,
  quantity_lost numeric(14,3) NOT NULL CHECK (quantity_lost > 0),
  unit text NOT NULL,
  estimated_value_lost_mxn numeric(14,2) CHECK (estimated_value_lost_mxn IS NULL OR estimated_value_lost_mxn >= 0),
  disposition text NOT NULL DEFAULT 'unknown'
    CHECK (disposition IN ('unknown','discarded','composted','animal_feed','processed','donated','discounted_sale','recovered')),
  inventory_impact text NOT NULL DEFAULT 'not_on_hand'
    CHECK (inventory_impact IN ('not_on_hand','on_hand')),
  evidence_url text,
  corrective_action text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,harvest_event_id) REFERENCES harvest_events(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS production_forecasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  season_id uuid NOT NULL,
  forecast_type text NOT NULL CHECK (forecast_type IN ('yield_baseline','availability_window','harvest_date','operator_estimate')),
  method text NOT NULL,
  model_version text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  expected_quantity numeric(14,3),
  lower_quantity numeric(14,3),
  upper_quantity numeric(14,3),
  unit text,
  expected_harvest_start date,
  expected_harvest_end date,
  data_coverage_score smallint CHECK (data_coverage_score IS NULL OR data_coverage_score BETWEEN 0 AND 100),
  calibration_status text NOT NULL DEFAULT 'not_validated'
    CHECK (calibration_status IN ('insufficient_data','exploratory','backtested','production_validated')),
  sample_cycles integer NOT NULL DEFAULT 0 CHECK (sample_cycles >= 0),
  source_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
  actual_quantity numeric(14,3),
  error_pct numeric(8,3),
  reviewed_by uuid,
  reviewed_at timestamptz,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE CASCADE,
  CHECK (lower_quantity IS NULL OR expected_quantity IS NULL OR lower_quantity <= expected_quantity),
  CHECK (upper_quantity IS NULL OR expected_quantity IS NULL OR upper_quantity >= expected_quantity)
);

CREATE TABLE IF NOT EXISTS quality_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  inspection_stage text NOT NULL CHECK (inspection_stage IN ('harvest','packing','storage','dispatch','receipt')),
  grade smallint CHECK (grade IS NULL OR grade BETWEEN 1 AND 5),
  moisture_pct numeric(5,2),
  temperature_c numeric(6,2),
  brix numeric(7,3),
  size_spec text,
  defects jsonb NOT NULL DEFAULT '[]'::jsonb,
  accepted_quantity numeric(14,3) CHECK (accepted_quantity IS NULL OR accepted_quantity >= 0),
  rejected_quantity numeric(14,3) CHECK (rejected_quantity IS NULL OR rejected_quantity >= 0),
  evidence_url text,
  inspector text,
  notes text,
  actor_user_id uuid,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS storage_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  site_id uuid,
  name text NOT NULL,
  storage_type text NOT NULL CHECK (storage_type IN ('ambient_warehouse','cold_room','freezer','silo','tank','yard','other')),
  capacity numeric(14,3) CHECK (capacity IS NULL OR capacity >= 0),
  unit text,
  min_temperature_c numeric(6,2),
  max_temperature_c numeric(6,2),
  active boolean NOT NULL DEFAULT true,
  evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  CHECK (min_temperature_c IS NULL OR max_temperature_c IS NULL OR min_temperature_c <= max_temperature_c)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  storage_asset_id uuid,
  movement_type text NOT NULL CHECK (movement_type IN ('received','stored','moved','reserved','released','dispatched','sold','lost','adjustment')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  reference_type text,
  reference_id uuid,
  from_location text,
  to_location text,
  evidence_url text,
  notes text,
  actor_user_id uuid,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,storage_asset_id) REFERENCES storage_assets(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS livestock_animals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  producer_id uuid NOT NULL,
  production_lot_id uuid,
  official_identifier text,
  official_identifier_system text,
  species text NOT NULL CHECK (species IN ('bovine','porcine','ovine','caprine','poultry','turkey','bee','other')),
  sex text CHECK (sex IS NULL OR sex IN ('female','male','unknown')),
  breed text,
  birth_date date,
  origin_location text,
  current_location text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','sold','slaughtered','dead','missing','transferred')),
  weight_kg numeric(10,3) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  identification_evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,official_identifier_system,official_identifier),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS livestock_health_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  animal_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('vaccination','treatment','veterinary_visit','test_result','reproductive_event','mortality','weight_check','other')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  product_or_procedure text,
  active_ingredient text,
  dosage text,
  batch_number text,
  withdrawal_days integer CHECK (withdrawal_days IS NULL OR withdrawal_days >= 0),
  veterinarian_name text,
  professional_license text,
  diagnosis_reference text,
  outcome text,
  evidence_url text,
  notes text,
  actor_user_id uuid,
  FOREIGN KEY (tenant_id,animal_id) REFERENCES livestock_animals(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS livestock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  animal_id uuid NOT NULL,
  moved_at timestamptz NOT NULL DEFAULT now(),
  origin text NOT NULL,
  destination text NOT NULL,
  movement_reason text NOT NULL,
  official_system text,
  official_movement_reference text,
  sanitary_certificate_reference text,
  official_status text NOT NULL DEFAULT 'not_checked'
    CHECK (official_status IN ('not_checked','pending','validated_by_authority','rejected','expired')),
  evidence_url text,
  notes text,
  actor_user_id uuid,
  FOREIGN KEY (tenant_id,animal_id) REFERENCES livestock_animals(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS regulatory_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('producer','production_site','production_lot','animal','buyer','order','shipment','carrier')),
  entity_id uuid NOT NULL,
  document_type text NOT NULL CHECK (document_type IN ('producer_registration','PGN','SINIIGA','REEMO','SINAMOPE','zoosanitary_certificate','phytosanitary_certificate','CFDI','carta_porte','food_safety','water_concession','land_rights','buyer_contract','other')),
  authority_name text,
  external_reference text,
  issued_at date,
  valid_until date,
  verification_status text NOT NULL DEFAULT 'not_checked'
    CHECK (verification_status IN ('not_checked','pending','verified','rejected','expired')),
  evidence_url text,
  notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR issued_at IS NULL OR valid_until >= issued_at)
);

CREATE TABLE IF NOT EXISTS carrier_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  legal_name text NOT NULL,
  contact_name text,
  phone text,
  email text,
  service_regions jsonb NOT NULL DEFAULT '[]'::jsonb,
  vehicle_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  cold_chain_capable boolean NOT NULL DEFAULT false,
  insurance_reference text,
  operating_permits jsonb NOT NULL DEFAULT '[]'::jsonb,
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','pending','verified','rejected')),
  evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id)
);

CREATE TABLE IF NOT EXISTS freight_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  carrier_id uuid NOT NULL,
  order_id uuid,
  origin jsonb NOT NULL,
  destination jsonb NOT NULL,
  commodity text NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  quoted_price_mxn numeric(14,2) NOT NULL CHECK (quoted_price_mxn >= 0),
  expected_pickup_at timestamptz,
  estimated_arrival_at timestamptz,
  cold_chain_required boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'quoted' CHECK (status IN ('quoted','accepted','rejected','expired')),
  quote_valid_until timestamptz,
  evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,carrier_id) REFERENCES carrier_profiles(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,order_id) REFERENCES orders(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS commercial_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  order_id uuid NOT NULL,
  gross_amount_mxn numeric(14,2) NOT NULL CHECK (gross_amount_mxn >= 0),
  deductions_mxn numeric(14,2) NOT NULL DEFAULT 0 CHECK (deductions_mxn >= 0),
  logistics_amount_mxn numeric(14,2) NOT NULL DEFAULT 0 CHECK (logistics_amount_mxn >= 0),
  net_amount_mxn numeric(14,2) NOT NULL CHECK (net_amount_mxn >= 0),
  payment_reference text,
  payment_method text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','partially_paid','paid','disputed','refunded')),
  due_at date,
  settled_at timestamptz,
  evidence_url text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,order_id) REFERENCES orders(tenant_id,id) ON DELETE RESTRICT,
  CHECK (net_amount_mxn = gross_amount_mxn - deductions_mxn - logistics_amount_mxn)
);

CREATE TABLE IF NOT EXISTS source_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_code text NOT NULL,
  source_url text NOT NULL,
  dataset_name text NOT NULL,
  geography text,
  period text,
  file_sha256 text,
  record_count integer NOT NULL DEFAULT 0 CHECK (record_count >= 0),
  imported_count integer NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  skipped_count integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed','partial')),
  error_summary text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS field_seasons_tenant_crop_idx ON field_seasons(tenant_id,crop,status);
CREATE INDEX IF NOT EXISTS field_observations_tenant_season_idx ON field_observations(tenant_id,season_id,observed_at DESC);
CREATE INDEX IF NOT EXISTS input_transactions_tenant_date_idx ON input_transactions(tenant_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS harvest_events_tenant_lot_idx ON harvest_events(tenant_id,production_lot_id,harvested_at DESC);
CREATE INDEX IF NOT EXISTS loss_incidents_tenant_date_idx ON loss_incidents(tenant_id,occurred_at DESC,cause_category);
CREATE INDEX IF NOT EXISTS forecasts_tenant_season_idx ON production_forecasts(tenant_id,season_id,generated_at DESC);
CREATE INDEX IF NOT EXISTS quality_inspections_tenant_lot_idx ON quality_inspections(tenant_id,production_lot_id,inspected_at DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_tenant_lot_idx ON inventory_movements(tenant_id,production_lot_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS animal_tenant_species_idx ON livestock_animals(tenant_id,species,status);
CREATE INDEX IF NOT EXISTS animal_health_tenant_time_idx ON livestock_health_events(tenant_id,animal_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS animal_movement_tenant_time_idx ON livestock_movements(tenant_id,animal_id,moved_at DESC);
CREATE INDEX IF NOT EXISTS regulatory_docs_tenant_entity_idx ON regulatory_documents(tenant_id,entity_type,entity_id,document_type);
CREATE INDEX IF NOT EXISTS carriers_tenant_status_idx ON carrier_profiles(tenant_id,verification_status);
CREATE INDEX IF NOT EXISTS freight_quotes_tenant_status_idx ON freight_quotes(tenant_id,status,quote_valid_until);
CREATE INDEX IF NOT EXISTS settlements_tenant_status_idx ON commercial_settlements(tenant_id,status,due_at);



-- Official production statistics imported from SIAP with source lineage.
CREATE TABLE IF NOT EXISTS official_production_statistics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_code text NOT NULL CHECK (source_code IN ('SIAP_AGRICULTURA','SIAP_PECUARIO','SIACON')),
  dataset_version text NOT NULL,
  reference_year smallint NOT NULL CHECK (reference_year BETWEEN 1980 AND 2100),
  geography_level text NOT NULL CHECK (geography_level IN ('national','state','municipality')),
  state_code text,
  state_name text,
  municipality_code text,
  municipality_name text,
  commodity_code text,
  commodity_name text NOT NULL,
  variety_or_species text,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  crop_cycle text,
  water_modality text,
  planted_area_ha numeric(16,4),
  harvested_area_ha numeric(16,4),
  damaged_area_ha numeric(16,4),
  yield_value numeric(18,6),
  yield_unit text,
  production_volume numeric(18,6),
  production_unit text,
  producer_price_mxn numeric(18,6),
  production_value_mxn numeric(20,2),
  headcount numeric(18,3),
  slaughter_count numeric(18,3),
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_url text NOT NULL,
  source_file_sha256 text NOT NULL,
  row_key text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  CHECK (planted_area_ha IS NULL OR planted_area_ha >= 0),
  CHECK (harvested_area_ha IS NULL OR harvested_area_ha >= 0),
  CHECK (damaged_area_ha IS NULL OR damaged_area_ha >= 0),
  CHECK (production_volume IS NULL OR production_volume >= 0),
  CHECK (producer_price_mxn IS NULL OR producer_price_mxn >= 0),
  UNIQUE (source_code,reference_year,row_key)
);

CREATE TABLE IF NOT EXISTS settlement_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  settlement_id uuid NOT NULL,
  amount_mxn numeric(14,2) NOT NULL CHECK (amount_mxn > 0),
  paid_at timestamptz NOT NULL DEFAULT now(),
  payment_reference text,
  payment_method text,
  evidence_url text,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed','reversed','disputed')),
  recorded_by uuid,
  notes text,
  FOREIGN KEY (tenant_id,settlement_id) REFERENCES commercial_settlements(tenant_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS official_stats_lookup_idx
  ON official_production_statistics(tenant_id,source_code,reference_year,geography_level,commodity_name);
CREATE INDEX IF NOT EXISTS settlement_payments_time_idx
  ON settlement_payments(tenant_id,settlement_id,paid_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS shipments_one_per_order_idx
  ON shipments(tenant_id,order_id);
CREATE UNIQUE INDEX IF NOT EXISTS settlements_one_per_order_idx
  ON commercial_settlements(tenant_id,order_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'field_seasons','field_observations','input_catalog','input_transactions','harvest_events',
    'loss_incidents','production_forecasts','quality_inspections','storage_assets','inventory_movements',
    'livestock_animals','livestock_health_events','livestock_movements','regulatory_documents',
    'carrier_profiles','freight_quotes','commercial_settlements','source_import_runs','official_production_statistics','settlement_payments'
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


-- Public statistical datasets are shared read-only reference data across tenants.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['official_production_statistics','source_import_runs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
    EXECUTE format('DROP POLICY IF EXISTS shared_or_tenant ON %I',t);
    EXECUTE format(
      'CREATE POLICY shared_or_tenant ON %I USING (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id()) WITH CHECK (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id())',
      t
    );
  END LOOP;
END $$;


-- Cross-tenant B2B network: explicit public projections expose only commercial fields.
CREATE TABLE IF NOT EXISTS public_marketplace_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  producer_display_name text NOT NULL,
  commodity text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  available_quantity numeric(14,3) NOT NULL CHECK (available_quantity >= 0),
  unit text NOT NULL,
  unit_price_mxn numeric(14,2) NOT NULL CHECK (unit_price_mxn >= 0),
  minimum_quality smallint CHECK (minimum_quality IS NULL OR minimum_quality BETWEEN 1 AND 5),
  state text,
  municipality text,
  available_from date,
  available_until date,
  delivery_terms text,
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','paused','withdrawn')),
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,offer_id),
  FOREIGN KEY (tenant_id,offer_id) REFERENCES offers(tenant_id,id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public_marketplace_demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  requirement_id uuid NOT NULL,
  buyer_display_name text NOT NULL,
  buyer_type text NOT NULL,
  commodity text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  minimum_quality smallint CHECK (minimum_quality IS NULL OR minimum_quality BETWEEN 1 AND 5),
  target_price_mxn numeric(14,2),
  needed_from date,
  needed_until date,
  destination_state text NOT NULL,
  destination_municipality text NOT NULL,
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','paused','withdrawn')),
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,requirement_id),
  FOREIGN KEY (tenant_id,requirement_id) REFERENCES buyer_requirements(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS marketplace_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE RESTRICT,
  seller_offer_id uuid NOT NULL,
  seller_lot_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  buyer_requirement_id uuid,
  seller_display_name text NOT NULL,
  buyer_display_name text NOT NULL,
  commodity text NOT NULL,
  production_kind text NOT NULL CHECK (production_kind IN ('crop','livestock','animal_product')),
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price_mxn numeric(14,2) NOT NULL CHECK (unit_price_mxn >= 0),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','accepted','confirmed','in_transit','delivered','cancelled','disputed')),
  delivery_due_at date,
  commercial_terms jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,seller_tenant_id,buyer_tenant_id),
  FOREIGN KEY (seller_tenant_id,seller_offer_id) REFERENCES offers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (seller_tenant_id,seller_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (buyer_tenant_id,buyer_id) REFERENCES buyers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (buyer_tenant_id,buyer_requirement_id) REFERENCES buyer_requirements(tenant_id,id) ON DELETE RESTRICT,
  CHECK (seller_tenant_id <> buyer_tenant_id)
);

CREATE TABLE IF NOT EXISTS marketplace_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marketplace_order_id uuid NOT NULL,
  seller_tenant_id uuid NOT NULL,
  buyer_tenant_id uuid NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (marketplace_order_id,seller_tenant_id,buyer_tenant_id)
    REFERENCES marketplace_orders(id,seller_tenant_id,buyer_tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS marketplace_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marketplace_order_id uuid NOT NULL,
  seller_tenant_id uuid NOT NULL,
  buyer_tenant_id uuid NOT NULL,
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
  UNIQUE (marketplace_order_id),
  UNIQUE (id,seller_tenant_id,buyer_tenant_id),
  FOREIGN KEY (marketplace_order_id,seller_tenant_id,buyer_tenant_id)
    REFERENCES marketplace_orders(id,seller_tenant_id,buyer_tenant_id) ON DELETE RESTRICT,
  CHECK (min_temperature_c IS NULL OR max_temperature_c IS NULL OR min_temperature_c <= max_temperature_c)
);

CREATE TABLE IF NOT EXISTS marketplace_shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL,
  seller_tenant_id uuid NOT NULL,
  buyer_tenant_id uuid NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('ready','dispatched','checkpoint','temperature_reading','delay','incident','delivered','cancelled')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  latitude numeric(9,6),
  longitude numeric(9,6),
  temperature_c numeric(5,2),
  quality_disposition text CHECK (quality_disposition IS NULL OR quality_disposition IN ('accepted','rejected','quarantined')),
  notes text,
  evidence_url text,
  actor_user_id uuid,
  FOREIGN KEY (shipment_id,seller_tenant_id,buyer_tenant_id)
    REFERENCES marketplace_shipments(id,seller_tenant_id,buyer_tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS marketplace_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  marketplace_order_id uuid NOT NULL,
  seller_tenant_id uuid NOT NULL,
  buyer_tenant_id uuid NOT NULL,
  gross_amount_mxn numeric(14,2) NOT NULL CHECK (gross_amount_mxn >= 0),
  deductions_mxn numeric(14,2) NOT NULL DEFAULT 0 CHECK (deductions_mxn >= 0),
  logistics_amount_mxn numeric(14,2) NOT NULL DEFAULT 0 CHECK (logistics_amount_mxn >= 0),
  net_amount_mxn numeric(14,2) NOT NULL CHECK (net_amount_mxn >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','partially_paid','paid','disputed','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  UNIQUE (marketplace_order_id),
  UNIQUE (id,seller_tenant_id,buyer_tenant_id),
  FOREIGN KEY (marketplace_order_id,seller_tenant_id,buyer_tenant_id)
    REFERENCES marketplace_orders(id,seller_tenant_id,buyer_tenant_id) ON DELETE RESTRICT,
  CHECK (net_amount_mxn = gross_amount_mxn - deductions_mxn - logistics_amount_mxn)
);

CREATE TABLE IF NOT EXISTS marketplace_settlement_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id uuid NOT NULL,
  seller_tenant_id uuid NOT NULL,
  buyer_tenant_id uuid NOT NULL,
  amount_mxn numeric(14,2) NOT NULL CHECK (amount_mxn > 0),
  paid_at timestamptz NOT NULL DEFAULT now(),
  payment_reference text,
  payment_method text,
  evidence_url text,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed','reversed','disputed')),
  actor_user_id uuid,
  FOREIGN KEY (settlement_id,seller_tenant_id,buyer_tenant_id)
    REFERENCES marketplace_settlements(id,seller_tenant_id,buyer_tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS public_offer_lookup_idx ON public_marketplace_offers(publication_status,commodity,production_kind,available_from);
CREATE INDEX IF NOT EXISTS public_demand_lookup_idx ON public_marketplace_demands(publication_status,commodity,production_kind,needed_from);
CREATE INDEX IF NOT EXISTS marketplace_orders_seller_idx ON marketplace_orders(seller_tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_orders_buyer_idx ON marketplace_orders(buyer_tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_events_time_idx ON marketplace_order_events(marketplace_order_id,occurred_at);
CREATE INDEX IF NOT EXISTS marketplace_shipments_status_idx ON marketplace_shipments(seller_tenant_id,status,estimated_arrival_at);
CREATE INDEX IF NOT EXISTS marketplace_payments_time_idx ON marketplace_settlement_payments(settlement_id,paid_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_shipment_one_delivery_idx ON marketplace_shipment_events(shipment_id) WHERE event_type='delivered';

ALTER TABLE public_marketplace_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_marketplace_offers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_public_read ON public_marketplace_offers;
CREATE POLICY marketplace_public_read ON public_marketplace_offers
  USING (tenant_id = nodaltra_current_tenant_id() OR publication_status = 'published')
  WITH CHECK (tenant_id = nodaltra_current_tenant_id());

ALTER TABLE public_marketplace_demands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_marketplace_demands FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_public_read ON public_marketplace_demands;
CREATE POLICY marketplace_public_read ON public_marketplace_demands
  USING (tenant_id = nodaltra_current_tenant_id() OR publication_status = 'published')
  WITH CHECK (tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_orders;
CREATE POLICY marketplace_parties ON marketplace_orders
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_order_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_order_events;
CREATE POLICY marketplace_parties ON marketplace_order_events
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_shipments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_shipments;
CREATE POLICY marketplace_parties ON marketplace_shipments
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_shipment_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_shipment_events;
CREATE POLICY marketplace_parties ON marketplace_shipment_events
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_settlements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_settlements;
CREATE POLICY marketplace_parties ON marketplace_settlements
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

ALTER TABLE marketplace_settlement_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_settlement_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_parties ON marketplace_settlement_payments;
CREATE POLICY marketplace_parties ON marketplace_settlement_payments
  USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());



-- Cross-tenant marketplace guardrails.
ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS buyer_confirmed_at timestamptz;
ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS inventory_reconciled_at timestamptz;
ALTER TABLE marketplace_shipments ADD COLUMN IF NOT EXISTS receipt_confirmed_at timestamptz;

DROP POLICY IF EXISTS marketplace_public_read ON public_marketplace_offers;
DROP POLICY IF EXISTS marketplace_public_select ON public_marketplace_offers;
DROP POLICY IF EXISTS marketplace_public_insert ON public_marketplace_offers;
DROP POLICY IF EXISTS marketplace_public_update ON public_marketplace_offers;
DROP POLICY IF EXISTS marketplace_public_delete ON public_marketplace_offers;
CREATE POLICY marketplace_public_select ON public_marketplace_offers
  FOR SELECT USING (tenant_id = nodaltra_current_tenant_id() OR publication_status = 'published');
CREATE POLICY marketplace_public_insert ON public_marketplace_offers
  FOR INSERT WITH CHECK (tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_public_update ON public_marketplace_offers
  FOR UPDATE USING (tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_public_delete ON public_marketplace_offers
  FOR DELETE USING (tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_public_read ON public_marketplace_demands;
DROP POLICY IF EXISTS marketplace_public_select ON public_marketplace_demands;
DROP POLICY IF EXISTS marketplace_public_insert ON public_marketplace_demands;
DROP POLICY IF EXISTS marketplace_public_update ON public_marketplace_demands;
DROP POLICY IF EXISTS marketplace_public_delete ON public_marketplace_demands;
CREATE POLICY marketplace_public_select ON public_marketplace_demands
  FOR SELECT USING (tenant_id = nodaltra_current_tenant_id() OR publication_status = 'published');
CREATE POLICY marketplace_public_insert ON public_marketplace_demands
  FOR INSERT WITH CHECK (tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_public_update ON public_marketplace_demands
  FOR UPDATE USING (tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_public_delete ON public_marketplace_demands
  FOR DELETE USING (tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_orders;
DROP POLICY IF EXISTS marketplace_orders_select ON marketplace_orders;
DROP POLICY IF EXISTS marketplace_orders_insert ON marketplace_orders;
DROP POLICY IF EXISTS marketplace_orders_update ON marketplace_orders;
CREATE POLICY marketplace_orders_select ON marketplace_orders
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_orders_insert ON marketplace_orders
  FOR INSERT WITH CHECK (buyer_tenant_id = nodaltra_current_tenant_id());
CREATE POLICY marketplace_orders_update ON marketplace_orders
  FOR UPDATE USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_order_events;
DROP POLICY IF EXISTS marketplace_order_events_select ON marketplace_order_events;
CREATE POLICY marketplace_order_events_select ON marketplace_order_events
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_order_events_insert ON marketplace_order_events;
CREATE POLICY marketplace_order_events_insert ON marketplace_order_events
  FOR INSERT WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_shipments;
DROP POLICY IF EXISTS marketplace_shipments_select ON marketplace_shipments;
CREATE POLICY marketplace_shipments_select ON marketplace_shipments
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_shipments_insert ON marketplace_shipments;
CREATE POLICY marketplace_shipments_insert ON marketplace_shipments
  FOR INSERT WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_shipments_update ON marketplace_shipments;
CREATE POLICY marketplace_shipments_update ON marketplace_shipments
  FOR UPDATE USING (seller_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_shipment_events;
DROP POLICY IF EXISTS marketplace_shipment_events_select ON marketplace_shipment_events;
CREATE POLICY marketplace_shipment_events_select ON marketplace_shipment_events
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_shipment_events_insert ON marketplace_shipment_events;
CREATE POLICY marketplace_shipment_events_insert ON marketplace_shipment_events
  FOR INSERT WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_settlements;
DROP POLICY IF EXISTS marketplace_settlements_select ON marketplace_settlements;
CREATE POLICY marketplace_settlements_select ON marketplace_settlements
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_settlements_insert ON marketplace_settlements;
CREATE POLICY marketplace_settlements_insert ON marketplace_settlements
  FOR INSERT WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_settlements_update ON marketplace_settlements;
CREATE POLICY marketplace_settlements_update ON marketplace_settlements
  FOR UPDATE USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());

DROP POLICY IF EXISTS marketplace_parties ON marketplace_settlement_payments;
DROP POLICY IF EXISTS marketplace_settlement_payments_select ON marketplace_settlement_payments;
CREATE POLICY marketplace_settlement_payments_select ON marketplace_settlement_payments
  FOR SELECT USING (seller_tenant_id = nodaltra_current_tenant_id() OR buyer_tenant_id = nodaltra_current_tenant_id());
DROP POLICY IF EXISTS marketplace_settlement_payments_insert ON marketplace_settlement_payments;
CREATE POLICY marketplace_settlement_payments_insert ON marketplace_settlement_payments
  FOR INSERT WITH CHECK (buyer_tenant_id = nodaltra_current_tenant_id());

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_order_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_tenant uuid := nodaltra_current_tenant_id();
DECLARE allowed boolean := false;
BEGIN
  IF NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.seller_offer_id IS DISTINCT FROM OLD.seller_offer_id
     OR NEW.seller_lot_id IS DISTINCT FROM OLD.seller_lot_id
     OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.buyer_requirement_id IS DISTINCT FROM OLD.buyer_requirement_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW.unit_price_mxn IS DISTINCT FROM OLD.unit_price_mxn
     OR NEW.commodity IS DISTINCT FROM OLD.commodity
     OR NEW.production_kind IS DISTINCT FROM OLD.production_kind
     OR NEW.seller_display_name IS DISTINCT FROM OLD.seller_display_name
     OR NEW.buyer_display_name IS DISTINCT FROM OLD.buyer_display_name
     OR NEW.commercial_terms IS DISTINCT FROM OLD.commercial_terms THEN
    RAISE EXCEPTION 'Marketplace order commercial terms and parties are immutable; use a new order or amendment event.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF actor_tenant = OLD.seller_tenant_id THEN
      allowed := (OLD.status = 'requested' AND NEW.status = 'accepted')
        OR (OLD.status IN ('accepted','confirmed') AND NEW.status = 'cancelled')
        OR (OLD.status = 'confirmed' AND NEW.status = 'in_transit')
        OR (OLD.status = 'in_transit' AND NEW.status = 'delivered'
            AND current_setting('app.marketplace_delivery_reconcile',true) = 'true');
    ELSIF actor_tenant = OLD.buyer_tenant_id THEN
      allowed := (OLD.status = 'accepted' AND NEW.status = 'confirmed')
        OR (OLD.status = 'requested' AND NEW.status = 'cancelled')
        OR (OLD.status IN ('accepted','confirmed','in_transit') AND NEW.status = 'disputed');
    END IF;
    IF NOT allowed THEN
      RAISE EXCEPTION 'Invalid marketplace order status transition for the current party.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_order_update_guard ON marketplace_orders;
CREATE TRIGGER marketplace_order_update_guard
BEFORE UPDATE ON marketplace_orders
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_order_update();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_shipment_update()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF nodaltra_current_tenant_id() IS DISTINCT FROM OLD.seller_tenant_id THEN
    RAISE EXCEPTION 'Only the seller tenant can update marketplace shipment state.';
  END IF;
  IF NEW.marketplace_order_id IS DISTINCT FROM OLD.marketplace_order_id
     OR NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.carrier_name IS DISTINCT FROM OLD.carrier_name
     OR NEW.vehicle_reference IS DISTINCT FROM OLD.vehicle_reference
     OR NEW.origin IS DISTINCT FROM OLD.origin
     OR NEW.destination IS DISTINCT FROM OLD.destination
     OR NEW.cold_chain_required IS DISTINCT FROM OLD.cold_chain_required
     OR NEW.min_temperature_c IS DISTINCT FROM OLD.min_temperature_c
     OR NEW.max_temperature_c IS DISTINCT FROM OLD.max_temperature_c THEN
    RAISE EXCEPTION 'Marketplace shipment parties and shipment specification are immutable.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_shipment_update_guard ON marketplace_shipments;
CREATE TRIGGER marketplace_shipment_update_guard
BEFORE UPDATE ON marketplace_shipments
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_shipment_update();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_settlement_update()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.marketplace_order_id IS DISTINCT FROM OLD.marketplace_order_id
     OR NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.gross_amount_mxn IS DISTINCT FROM OLD.gross_amount_mxn
     OR NEW.deductions_mxn IS DISTINCT FROM OLD.deductions_mxn
     OR NEW.logistics_amount_mxn IS DISTINCT FROM OLD.logistics_amount_mxn
     OR NEW.net_amount_mxn IS DISTINCT FROM OLD.net_amount_mxn THEN
    RAISE EXCEPTION 'Marketplace settlement amounts and parties are immutable.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_settlement_update_guard ON marketplace_settlements;
CREATE TRIGGER marketplace_settlement_update_guard
BEFORE UPDATE ON marketplace_settlements
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_settlement_update();

CREATE OR REPLACE FUNCTION nodaltra_reject_marketplace_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Marketplace events and payment records are append-only; record a compensating event.';
END $$;

DROP TRIGGER IF EXISTS marketplace_order_events_append_only ON marketplace_order_events;
CREATE TRIGGER marketplace_order_events_append_only
BEFORE UPDATE OR DELETE ON marketplace_order_events
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS marketplace_shipment_events_append_only ON marketplace_shipment_events;
CREATE TRIGGER marketplace_shipment_events_append_only
BEFORE UPDATE OR DELETE ON marketplace_shipment_events
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS marketplace_settlement_payments_append_only ON marketplace_settlement_payments;
CREATE TRIGGER marketplace_settlement_payments_append_only
BEFORE UPDATE OR DELETE ON marketplace_settlement_payments
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_shipment_event()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.event_type = 'delivered' AND NEW.buyer_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'Delivery receipt must be recorded by the buyer tenant.';
  END IF;
  IF NEW.event_type IN ('ready','dispatched','checkpoint','temperature_reading','delay','incident','cancelled')
     AND NEW.seller_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'Operational shipment events must be recorded by the seller tenant.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_shipment_event_actor_guard ON marketplace_shipment_events;
CREATE TRIGGER marketplace_shipment_event_actor_guard
BEFORE INSERT ON marketplace_shipment_events
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_shipment_event();



ALTER TABLE public_marketplace_offers ADD COLUMN IF NOT EXISTS quality_grade smallint
  CHECK (quality_grade IS NULL OR quality_grade BETWEEN 1 AND 5);

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_order_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE listing public_marketplace_offers%ROWTYPE;
DECLARE buyer buyers%ROWTYPE;
DECLARE requirement buyer_requirements%ROWTYPE;
BEGIN
  IF NEW.buyer_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'A marketplace order must be initiated by its buyer tenant.';
  END IF;
  IF NEW.seller_tenant_id = NEW.buyer_tenant_id THEN
    RAISE EXCEPTION 'Cross-tenant marketplace orders require two different workspaces.';
  END IF;
  SELECT * INTO listing FROM public_marketplace_offers
   WHERE tenant_id=NEW.seller_tenant_id AND offer_id=NEW.seller_offer_id
     AND production_lot_id=NEW.seller_lot_id AND publication_status='published';
  IF NOT FOUND OR listing.available_quantity < NEW.quantity THEN
    RAISE EXCEPTION 'Published seller offer is unavailable or has insufficient visible quantity.';
  END IF;
  SELECT * INTO buyer FROM buyers WHERE id=NEW.buyer_id AND tenant_id=NEW.buyer_tenant_id
    AND verification_status='verified';
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace buyer must be verified.'; END IF;
  IF NEW.buyer_requirement_id IS NOT NULL THEN
    SELECT * INTO requirement FROM buyer_requirements
      WHERE id=NEW.buyer_requirement_id AND tenant_id=NEW.buyer_tenant_id
        AND buyer_id=NEW.buyer_id AND status='open';
    IF NOT FOUND THEN RAISE EXCEPTION 'Buyer requirement is not open or does not belong to the buyer.'; END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_order_insert_guard ON marketplace_orders;
CREATE TRIGGER marketplace_order_insert_guard
BEFORE INSERT ON marketplace_orders
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_order_insert();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_order_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_tenant uuid := nodaltra_current_tenant_id();
DECLARE allowed boolean := false;
DECLARE reconcile boolean := current_setting('app.marketplace_delivery_reconcile',true) = 'true';
BEGIN
  IF NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.seller_offer_id IS DISTINCT FROM OLD.seller_offer_id
     OR NEW.seller_lot_id IS DISTINCT FROM OLD.seller_lot_id
     OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.buyer_requirement_id IS DISTINCT FROM OLD.buyer_requirement_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW.unit_price_mxn IS DISTINCT FROM OLD.unit_price_mxn
     OR NEW.commodity IS DISTINCT FROM OLD.commodity
     OR NEW.production_kind IS DISTINCT FROM OLD.production_kind
     OR NEW.seller_display_name IS DISTINCT FROM OLD.seller_display_name
     OR NEW.buyer_display_name IS DISTINCT FROM OLD.buyer_display_name
     OR NEW.commercial_terms IS DISTINCT FROM OLD.commercial_terms THEN
    RAISE EXCEPTION 'Marketplace order commercial terms and parties are immutable; use an amendment event.';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF actor_tenant = OLD.seller_tenant_id THEN
      allowed := (OLD.status = 'requested' AND NEW.status = 'accepted')
        OR (OLD.status IN ('accepted','confirmed') AND NEW.status = 'cancelled')
        OR (OLD.status = 'confirmed' AND NEW.status = 'in_transit')
        OR (OLD.status = 'in_transit' AND NEW.status = 'delivered' AND reconcile);
    ELSIF actor_tenant = OLD.buyer_tenant_id THEN
      allowed := (OLD.status = 'accepted' AND NEW.status = 'confirmed')
        OR (OLD.status = 'requested' AND NEW.status = 'cancelled')
        OR (OLD.status IN ('accepted','confirmed','in_transit') AND NEW.status = 'disputed');
    END IF;
    IF NOT allowed THEN RAISE EXCEPTION 'Invalid marketplace order status transition for the current party.'; END IF;
  END IF;
  IF actor_tenant = OLD.seller_tenant_id AND NOT reconcile
     AND NEW.inventory_reconciled_at IS DISTINCT FROM OLD.inventory_reconciled_at THEN
    RAISE EXCEPTION 'Only the controlled delivery reconciliation may change inventory_reconciled_at.';
  END IF;
  IF actor_tenant = OLD.buyer_tenant_id
     AND NEW.inventory_reconciled_at IS DISTINCT FROM OLD.inventory_reconciled_at THEN
    RAISE EXCEPTION 'Buyer tenant cannot modify seller inventory reconciliation.';
  END IF;
  IF actor_tenant = OLD.seller_tenant_id
     AND NEW.buyer_confirmed_at IS DISTINCT FROM OLD.buyer_confirmed_at THEN
    RAISE EXCEPTION 'Only the buyer tenant can confirm an order.';
  END IF;
  IF actor_tenant = OLD.buyer_tenant_id AND NEW.buyer_confirmed_at IS DISTINCT FROM OLD.buyer_confirmed_at
     AND NOT (OLD.status='accepted' AND NEW.status='confirmed' AND NEW.buyer_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Buyer confirmation timestamp can only be set while confirming an accepted order.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_settlement_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row marketplace_orders%ROWTYPE;
BEGIN
  IF NEW.seller_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'Only the seller tenant can issue a marketplace settlement.';
  END IF;
  SELECT * INTO order_row FROM marketplace_orders
    WHERE id=NEW.marketplace_order_id AND seller_tenant_id=NEW.seller_tenant_id
      AND buyer_tenant_id=NEW.buyer_tenant_id AND status='delivered'
      AND inventory_reconciled_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Settlement requires a delivered order with reconciled seller inventory.'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_settlement_insert_guard ON marketplace_settlements;
CREATE TRIGGER marketplace_settlement_insert_guard
BEFORE INSERT ON marketplace_settlements
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_settlement_insert();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_payment_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settlement marketplace_settlements%ROWTYPE;
BEGIN
  IF NEW.buyer_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'Only the buyer tenant can record marketplace settlement payment.';
  END IF;
  SELECT * INTO settlement FROM marketplace_settlements
    WHERE id=NEW.settlement_id AND seller_tenant_id=NEW.seller_tenant_id
      AND buyer_tenant_id=NEW.buyer_tenant_id AND status IN ('pending','partially_paid');
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace settlement is not open for payment.'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_payment_insert_guard ON marketplace_settlement_payments;
CREATE TRIGGER marketplace_payment_insert_guard
BEFORE INSERT ON marketplace_settlement_payments
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_payment_insert();

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_shipment_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row marketplace_orders%ROWTYPE;
BEGIN
  IF NEW.seller_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'Only seller tenant can create a marketplace shipment.';
  END IF;
  SELECT * INTO order_row FROM marketplace_orders
    WHERE id=NEW.marketplace_order_id AND seller_tenant_id=NEW.seller_tenant_id
      AND buyer_tenant_id=NEW.buyer_tenant_id AND status='confirmed';
  IF NOT FOUND THEN RAISE EXCEPTION 'A buyer-confirmed order is required before shipment creation.'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS marketplace_shipment_insert_guard ON marketplace_shipments;
CREATE TRIGGER marketplace_shipment_insert_guard
BEFORE INSERT ON marketplace_shipments
FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_marketplace_shipment_insert();



ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS cancellation_initiated_by text
  CHECK (cancellation_initiated_by IS NULL OR cancellation_initiated_by IN ('buyer','seller'));
ALTER TABLE marketplace_orders ADD COLUMN IF NOT EXISTS cancellation_acknowledged_at timestamptz;

CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_order_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_tenant uuid := nodaltra_current_tenant_id();
DECLARE allowed boolean := false;
DECLARE reconcile boolean := current_setting('app.marketplace_delivery_reconcile',true) = 'true';
BEGIN
  IF NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.seller_offer_id IS DISTINCT FROM OLD.seller_offer_id
     OR NEW.seller_lot_id IS DISTINCT FROM OLD.seller_lot_id
     OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.buyer_requirement_id IS DISTINCT FROM OLD.buyer_requirement_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW.unit_price_mxn IS DISTINCT FROM OLD.unit_price_mxn
     OR NEW.commodity IS DISTINCT FROM OLD.commodity
     OR NEW.production_kind IS DISTINCT FROM OLD.production_kind
     OR NEW.seller_display_name IS DISTINCT FROM OLD.seller_display_name
     OR NEW.buyer_display_name IS DISTINCT FROM OLD.buyer_display_name
     OR NEW.commercial_terms IS DISTINCT FROM OLD.commercial_terms THEN
    RAISE EXCEPTION 'Marketplace order commercial terms and parties are immutable; use an amendment event.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF actor_tenant = OLD.seller_tenant_id THEN
      allowed := (OLD.status = 'requested' AND NEW.status IN ('accepted','cancelled'))
        OR (OLD.status IN ('accepted','confirmed') AND NEW.status = 'cancelled')
        OR (OLD.status = 'confirmed' AND NEW.status = 'in_transit')
        OR (OLD.status = 'in_transit' AND NEW.status = 'delivered' AND reconcile);
    ELSIF actor_tenant = OLD.buyer_tenant_id THEN
      allowed := (OLD.status = 'accepted' AND NEW.status = 'confirmed')
        OR (OLD.status = 'requested' AND NEW.status = 'cancelled')
        OR (OLD.status IN ('accepted','confirmed','in_transit') AND NEW.status = 'disputed');
    END IF;
    IF NOT allowed THEN RAISE EXCEPTION 'Invalid marketplace order status transition for the current party.'; END IF;
  END IF;

  IF NEW.cancellation_initiated_by IS DISTINCT FROM OLD.cancellation_initiated_by THEN
    IF NEW.status <> 'cancelled'
       OR OLD.status = 'cancelled'
       OR (actor_tenant = OLD.buyer_tenant_id AND NEW.cancellation_initiated_by <> 'buyer')
       OR (actor_tenant = OLD.seller_tenant_id AND NEW.cancellation_initiated_by <> 'seller')
       OR actor_tenant NOT IN (OLD.seller_tenant_id,OLD.buyer_tenant_id) THEN
      RAISE EXCEPTION 'Cancellation origin must identify the party that initiated a permitted cancellation.';
    END IF;
  END IF;

  IF NEW.cancellation_acknowledged_at IS DISTINCT FROM OLD.cancellation_acknowledged_at THEN
    IF actor_tenant IS DISTINCT FROM OLD.buyer_tenant_id
       OR NEW.status <> 'cancelled'
       OR NEW.cancellation_initiated_by <> 'seller'
       OR OLD.cancellation_acknowledged_at IS NOT NULL
       OR NEW.cancellation_acknowledged_at IS NULL THEN
      RAISE EXCEPTION 'Only the buyer may acknowledge a seller-initiated cancellation, once.';
    END IF;
  END IF;

  IF actor_tenant = OLD.seller_tenant_id AND NOT reconcile
     AND NEW.inventory_reconciled_at IS DISTINCT FROM OLD.inventory_reconciled_at THEN
    RAISE EXCEPTION 'Only controlled delivery reconciliation may change inventory_reconciled_at.';
  END IF;
  IF actor_tenant = OLD.buyer_tenant_id
     AND NEW.inventory_reconciled_at IS DISTINCT FROM OLD.inventory_reconciled_at THEN
    RAISE EXCEPTION 'Buyer tenant cannot modify seller inventory reconciliation.';
  END IF;
  IF actor_tenant = OLD.seller_tenant_id
     AND NEW.buyer_confirmed_at IS DISTINCT FROM OLD.buyer_confirmed_at THEN
    RAISE EXCEPTION 'Only the buyer tenant can confirm an order.';
  END IF;
  IF actor_tenant = OLD.buyer_tenant_id AND NEW.buyer_confirmed_at IS DISTINCT FROM OLD.buyer_confirmed_at
     AND NOT (OLD.status='accepted' AND NEW.status='confirmed' AND NEW.buyer_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Buyer confirmation timestamp can only be set while confirming an accepted order.';
  END IF;
  RETURN NEW;
END $$;



CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_settlement_update()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE paid numeric(14,2);
DECLARE actor uuid := nodaltra_current_tenant_id();
BEGIN
  IF NEW.marketplace_order_id IS DISTINCT FROM OLD.marketplace_order_id
     OR NEW.seller_tenant_id IS DISTINCT FROM OLD.seller_tenant_id
     OR NEW.buyer_tenant_id IS DISTINCT FROM OLD.buyer_tenant_id
     OR NEW.gross_amount_mxn IS DISTINCT FROM OLD.gross_amount_mxn
     OR NEW.deductions_mxn IS DISTINCT FROM OLD.deductions_mxn
     OR NEW.logistics_amount_mxn IS DISTINCT FROM OLD.logistics_amount_mxn
     OR NEW.net_amount_mxn IS DISTINCT FROM OLD.net_amount_mxn THEN
    RAISE EXCEPTION 'Marketplace settlement amounts and parties are immutable.';
  END IF;
  IF actor=OLD.seller_tenant_id THEN
    RAISE EXCEPTION 'Seller cannot mark buyer payments as received; payment status is derived from buyer-side payment records.';
  END IF;
  IF actor IS DISTINCT FROM OLD.buyer_tenant_id THEN
    RAISE EXCEPTION 'Only the buyer may update settlement payment status.';
  END IF;
  SELECT COALESCE(SUM(amount_mxn),0)::numeric(14,2) INTO paid
    FROM marketplace_settlement_payments
    WHERE settlement_id=OLD.id AND status='confirmed';
  IF NEW.status='paid' AND paid < OLD.net_amount_mxn-0.005 THEN
    RAISE EXCEPTION 'Settlement cannot be marked paid before confirmed payments cover the net amount.';
  END IF;
  IF NEW.status='partially_paid' AND (paid <= 0 OR paid >= OLD.net_amount_mxn-0.005) THEN
    RAISE EXCEPTION 'Partially paid status must reflect a positive remaining balance.';
  END IF;
  IF NEW.status NOT IN ('paid','partially_paid') THEN
    RAISE EXCEPTION 'Buyer payment action can only mark a settlement partially_paid or paid.';
  END IF;
  IF NEW.status='paid' AND NEW.settled_at IS NULL THEN
    RAISE EXCEPTION 'A paid settlement must have settled_at.';
  END IF;
  IF NEW.status='partially_paid' AND NEW.settled_at IS NOT NULL THEN
    RAISE EXCEPTION 'A partially paid settlement cannot have settled_at.';
  END IF;
  RETURN NEW;
END $$;



-- Event history is append-only. Corrections are represented by compensating records.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'audit_log','traceability_events','shipment_events','loss_assessments',
    'loss_incidents','harvest_events','livestock_health_events','livestock_movements',
    'inventory_movements','field_observations','quality_inspections'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS nodaltra_append_only ON %I',t);
    EXECUTE format(
      'CREATE TRIGGER nodaltra_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation()',
      t
    );
  END LOOP;
END $$;



CREATE OR REPLACE FUNCTION nodaltra_guard_marketplace_order_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE listing public_marketplace_offers%ROWTYPE;
DECLARE buyer buyers%ROWTYPE;
DECLARE requirement buyer_requirements%ROWTYPE;
DECLARE requirement_reserved numeric(14,3);
DECLARE requirement_fulfilled numeric(14,3);
BEGIN
  IF NEW.buyer_tenant_id IS DISTINCT FROM nodaltra_current_tenant_id() THEN
    RAISE EXCEPTION 'A marketplace order must be initiated by its buyer tenant.';
  END IF;
  IF NEW.seller_tenant_id = NEW.buyer_tenant_id THEN
    RAISE EXCEPTION 'Cross-tenant marketplace orders require two different workspaces.';
  END IF;
  SELECT * INTO listing FROM public_marketplace_offers
   WHERE tenant_id=NEW.seller_tenant_id AND offer_id=NEW.seller_offer_id
     AND production_lot_id=NEW.seller_lot_id AND publication_status='published';
  IF NOT FOUND OR listing.available_quantity < NEW.quantity THEN
    RAISE EXCEPTION 'Published seller offer is unavailable or has insufficient visible quantity.';
  END IF;
  IF NEW.commodity IS DISTINCT FROM listing.commodity
     OR NEW.production_kind IS DISTINCT FROM listing.production_kind
     OR NEW.unit IS DISTINCT FROM listing.unit
     OR NEW.unit_price_mxn IS DISTINCT FROM listing.unit_price_mxn
     OR NEW.seller_display_name IS DISTINCT FROM listing.producer_display_name THEN
    RAISE EXCEPTION 'Marketplace order snapshot does not match the published seller offer.';
  END IF;
  SELECT * INTO buyer FROM buyers WHERE id=NEW.buyer_id AND tenant_id=NEW.buyer_tenant_id
    AND verification_status='verified';
  IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace buyer must be verified.'; END IF;
  IF NEW.buyer_display_name IS DISTINCT FROM buyer.display_name THEN
    RAISE EXCEPTION 'Buyer display name does not match the verified buyer record.';
  END IF;
  IF NEW.buyer_requirement_id IS NOT NULL THEN
    SELECT * INTO requirement FROM buyer_requirements
      WHERE id=NEW.buyer_requirement_id AND tenant_id=NEW.buyer_tenant_id
        AND buyer_id=NEW.buyer_id AND status='open';
    IF NOT FOUND THEN RAISE EXCEPTION 'Buyer requirement is not open or does not belong to the buyer.'; END IF;
    IF requirement.commodity <> NEW.commodity OR requirement.production_kind <> NEW.production_kind THEN
      RAISE EXCEPTION 'Buyer requirement does not match the marketplace order commodity.';
    END IF;
    IF requirement.unit=NEW.unit THEN
      IF requirement.reserved_quantity+requirement.fulfilled_quantity > requirement.quantity THEN
        RAISE EXCEPTION 'Buyer requirement reservation exceeds its requested quantity.';
      END IF;
    ELSIF NOT ((requirement.unit='kg' AND NEW.unit='ton') OR (requirement.unit='ton' AND NEW.unit='kg')) THEN
      RAISE EXCEPTION 'Buyer requirement unit cannot be reconciled to the offer unit.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

