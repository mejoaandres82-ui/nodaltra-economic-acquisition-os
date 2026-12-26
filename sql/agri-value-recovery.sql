-- NODALTRA Value Recovery & International Buyer Intelligence.
-- Records secondary material streams separately from primary lot inventory.
-- No stream is presumed safe for human food, animal feed or industrial use.
CREATE TABLE IF NOT EXISTS agri_material_streams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  producer_id uuid NOT NULL,
  production_lot_id uuid,
  material_name text NOT NULL CHECK (length(trim(material_name)) BETWEEN 2 AND 180),
  material_category text NOT NULL CHECK (material_category IN (
    'primary_product','off_spec_product','surplus','byproduct','agricultural_residue',
    'livestock_manure','processing_side_stream','rejected_material','other'
  )),
  source_stage text NOT NULL CHECK (source_stage IN (
    'farm','harvest','collection','packing','storage','processing','livestock','other'
  )),
  quantity numeric(16,3) NOT NULL CHECK (quantity > 0),
  available_quantity numeric(16,3) NOT NULL CHECK (available_quantity >= 0),
  unit text NOT NULL CHECK (unit IN ('kg','ton','piece','head','liter','box','crate','dozen','hive')),
  quality_class text NOT NULL DEFAULT 'unknown' CHECK (quality_class IN (
    'unknown','food_grade_candidate','feed_grade_candidate','industrial_candidate','non_food','contaminated'
  )),
  safety_status text NOT NULL DEFAULT 'pending_review' CHECK (safety_status IN (
    'not_assessed','pending_review','approved_food','approved_feed','approved_industrial','rejected'
  )),
  moisture_pct numeric(6,3) CHECK (moisture_pct IS NULL OR moisture_pct BETWEEN 0 AND 100),
  temperature_c numeric(7,3),
  expires_at timestamptz,
  generated_at timestamptz NOT NULL DEFAULT now(),
  available_from timestamptz,
  location_text text,
  storage_requirements text,
  evidence_url text CHECK (evidence_url IS NULL OR evidence_url ~* '^https://'),
  status text NOT NULL DEFAULT 'identified' CHECK (status IN (
    'identified','assessed','available','reserved','partially_sold','sold','processed','recovered','disposed','closed'
  )),
  notes text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  CHECK (available_quantity <= quantity),
  CHECK (available_from IS NULL OR available_from >= generated_at - interval '365 days')
);

CREATE TABLE IF NOT EXISTS agri_recovery_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  material_stream_id uuid NOT NULL,
  route_code text NOT NULL CHECK (route_code IN (
    'direct_food_sale','food_processing','animal_feed','industrial_ingredient',
    'compost_soil_amendment','anaerobic_digestion','bioenergy','material_recycling','controlled_disposal'
  )),
  suitability_status text NOT NULL DEFAULT 'requires_review' CHECK (suitability_status IN (
    'candidate','requires_review','approved','rejected','executed'
  )),
  rationale text NOT NULL CHECK (length(trim(rationale)) BETWEEN 5 AND 3000),
  expected_output_quantity numeric(16,3) CHECK (expected_output_quantity IS NULL OR expected_output_quantity >= 0),
  output_unit text,
  gross_value_mxn numeric(16,2) CHECK (gross_value_mxn IS NULL OR gross_value_mxn >= 0),
  processing_cost_mxn numeric(16,2) CHECK (processing_cost_mxn IS NULL OR processing_cost_mxn >= 0),
  packaging_cost_mxn numeric(16,2) CHECK (packaging_cost_mxn IS NULL OR packaging_cost_mxn >= 0),
  logistics_cost_mxn numeric(16,2) CHECK (logistics_cost_mxn IS NULL OR logistics_cost_mxn >= 0),
  certification_cost_mxn numeric(16,2) CHECK (certification_cost_mxn IS NULL OR certification_cost_mxn >= 0),
  other_cost_mxn numeric(16,2) CHECK (other_cost_mxn IS NULL OR other_cost_mxn >= 0),
  net_value_mxn numeric(16,2) GENERATED ALWAYS AS (
    CASE WHEN gross_value_mxn IS NOT NULL
      AND processing_cost_mxn IS NOT NULL
      AND packaging_cost_mxn IS NOT NULL
      AND logistics_cost_mxn IS NOT NULL
      AND certification_cost_mxn IS NOT NULL
      AND other_cost_mxn IS NOT NULL
    THEN gross_value_mxn - processing_cost_mxn - packaging_cost_mxn - logistics_cost_mxn
      - certification_cost_mxn - other_cost_mxn
    ELSE NULL END
  ) STORED,
  cost_basis text NOT NULL DEFAULT 'incomplete' CHECK (cost_basis IN ('incomplete','operator_quote','supplier_quote','historical_actual','verified_offer')),
  assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_url text CHECK (evidence_url IS NULL OR evidence_url ~* '^https://'),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,material_stream_id) REFERENCES agri_material_streams(tenant_id,id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS agri_buyer_sourcing_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  company_name text NOT NULL CHECK (length(trim(company_name)) BETWEEN 2 AND 220),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  country_name text NOT NULL,
  region_name text,
  city_name text,
  buyer_segment text NOT NULL CHECK (buyer_segment IN (
    'importer','processor','manufacturer','wholesaler','distributor','retailer','feed_mill',
    'ingredient_buyer','trader','cooperative','institutional','other'
  )),
  industry text,
  commodities text[] NOT NULL DEFAULT '{}',
  hs_codes text[] NOT NULL DEFAULT '{}',
  website_url text CHECK (website_url IS NULL OR website_url ~* '^https://'),
  source_name text NOT NULL,
  source_url text NOT NULL CHECK (source_url ~* '^https://'),
  source_checked_at timestamptz NOT NULL DEFAULT now(),
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN (
    'unverified','evidence_review','verified','rejected'
  )),
  status text NOT NULL DEFAULT 'identified' CHECK (status IN (
    'identified','researching','qualified','contacted','negotiating','onboarded','rejected','stale'
  )),
  verified_by uuid,
  verified_at timestamptz,
  verification_evidence_url text CHECK (verification_evidence_url IS NULL OR verification_evidence_url ~* '^https://'),
  converted_buyer_id uuid,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,converted_buyer_id) REFERENCES buyers(tenant_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS agri_material_streams_tenant_status_idx
  ON agri_material_streams(tenant_id,status,generated_at DESC);
CREATE INDEX IF NOT EXISTS agri_material_streams_lot_idx
  ON agri_material_streams(tenant_id,production_lot_id) WHERE production_lot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agri_recovery_assessments_stream_idx
  ON agri_recovery_assessments(tenant_id,material_stream_id,created_at DESC);
CREATE INDEX IF NOT EXISTS agri_buyer_sourcing_country_status_idx
  ON agri_buyer_sourcing_leads(tenant_id,country_code,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS agri_buyer_sourcing_hs_idx
  ON agri_buyer_sourcing_leads USING gin(hs_codes);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agri_material_streams','agri_recovery_assessments','agri_buyer_sourcing_leads'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I',t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = nodaltra_current_tenant_id()) WITH CHECK (tenant_id = nodaltra_current_tenant_id())',
      t
    );
  END LOOP;
END $$;
