-- NODALTRA Agro Value Recovery, Recovered Products and International Buyer Intelligence.
-- This migration extends the existing Agro & Livestock OS. It does not create a parallel tenant model.
-- Raw material is never assumed safe for food, feed or industrial use. Product outputs are quarantined
-- until a second, output-specific review has been recorded.

-- The loss record is the source of truth for an observed loss. A material stream may reference it.
CREATE UNIQUE INDEX IF NOT EXISTS loss_incidents_tenant_id_unique_idx
  ON loss_incidents(tenant_id,id);

ALTER TABLE buyers ADD COLUMN IF NOT EXISTS country_code char(2) NOT NULL DEFAULT 'MX';
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS commercial_evidence_url text CHECK (commercial_evidence_url IS NULL OR commercial_evidence_url ~* '^https://');
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS country_name text NOT NULL DEFAULT 'Mexico';
ALTER TABLE buyers ADD COLUMN IF NOT EXISTS commercial_readiness text NOT NULL DEFAULT 'identity_only';
ALTER TABLE buyers DROP CONSTRAINT IF EXISTS buyers_buyer_type_check;
ALTER TABLE buyers ADD CONSTRAINT buyers_buyer_type_check CHECK (buyer_type IN (
  'processor','manufacturer','wholesaler','retailer','distributor','exporter','importer',
  'feed_mill','ingredient_buyer','institution','other'
));
ALTER TABLE buyers DROP CONSTRAINT IF EXISTS buyers_country_code_check;
ALTER TABLE buyers ADD CONSTRAINT buyers_country_code_check CHECK (country_code ~ '^[A-Z]{2}$');
ALTER TABLE buyers DROP CONSTRAINT IF EXISTS buyers_commercial_readiness_check;
ALTER TABLE buyers ADD CONSTRAINT buyers_commercial_readiness_check CHECK (
  commercial_readiness IN ('identity_only','commercially_qualified','transaction_ready')
);

-- A material stream is a separately weighed/estimated stream, not merely a risk score or an accounting write-off.
CREATE TABLE IF NOT EXISTS agri_material_streams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  producer_id uuid NOT NULL,
  production_lot_id uuid,
  source_loss_incident_id uuid,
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
  reviewed_quality_class text CHECK (reviewed_quality_class IS NULL OR reviewed_quality_class IN (
    'unknown','food_grade_candidate','feed_grade_candidate','industrial_candidate','non_food','contaminated'
  )),
  safety_reviewed_by uuid,
  safety_reviewed_at timestamptz,
  safety_review_note text,
  measurement_method text NOT NULL DEFAULT 'producer_report' CHECK (measurement_method IN (
    'producer_report','operator_weighing','calibrated_scale','laboratory_analysis','sensor','imported_record'
  )),
  source_class text NOT NULL DEFAULT 'producer_report' CHECK (source_class IN (
    'producer_report','operator_verified','calibrated_instrument','laboratory','public_dataset','external_system'
  )),
  confidence_score smallint CHECK (confidence_score IS NULL OR confidence_score BETWEEN 0 AND 100),
  observed_at timestamptz NOT NULL DEFAULT now(),
  moisture_pct numeric(6,3) CHECK (moisture_pct IS NULL OR moisture_pct BETWEEN 0 AND 100),
  temperature_c numeric(7,3),
  expires_at timestamptz,
  generated_at timestamptz NOT NULL DEFAULT now(),
  available_from timestamptz,
  location_text text,
  storage_requirements text,
  evidence_url text CHECK (evidence_url IS NULL OR evidence_url ~* '^https://'),
  status text NOT NULL DEFAULT 'identified' CHECK (status IN (
    'identified','assessed','available','reserved','partially_sold','partially_processed',
    'sold','processed','recovered','disposed','closed'
  )),
  notes text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,source_loss_incident_id) REFERENCES loss_incidents(tenant_id,id) ON DELETE RESTRICT,
  CHECK (available_quantity <= quantity)
);

CREATE INDEX IF NOT EXISTS agri_material_streams_tenant_status_idx
  ON agri_material_streams(tenant_id,status,observed_at DESC);
CREATE INDEX IF NOT EXISTS agri_material_streams_lot_idx
  ON agri_material_streams(tenant_id,production_lot_id) WHERE production_lot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agri_material_streams_loss_idx
  ON agri_material_streams(tenant_id,source_loss_incident_id) WHERE source_loss_incident_id IS NOT NULL;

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
  cost_basis text NOT NULL DEFAULT 'incomplete' CHECK (cost_basis IN (
    'incomplete','operator_quote','supplier_quote','historical_actual','verified_offer'
  )),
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

-- A stream can be converted to a traded lot only through a recorded transformation and a second output-safety review.
ALTER TABLE production_lots ADD COLUMN IF NOT EXISTS recovered_from_material_stream_id uuid;
ALTER TABLE production_lots DROP CONSTRAINT IF EXISTS production_lots_production_kind_check;
ALTER TABLE production_lots ADD CONSTRAINT production_lots_production_kind_check
  CHECK (production_kind IN ('crop','livestock','animal_product','recovered_material'));

ALTER TABLE buyer_requirements DROP CONSTRAINT IF EXISTS buyer_requirements_production_kind_check;
ALTER TABLE buyer_requirements ADD CONSTRAINT buyer_requirements_production_kind_check
  CHECK (production_kind IN ('crop','livestock','animal_product','recovered_material'));

ALTER TABLE public_marketplace_offers DROP CONSTRAINT IF EXISTS public_marketplace_offers_production_kind_check;
ALTER TABLE public_marketplace_offers ADD CONSTRAINT public_marketplace_offers_production_kind_check
  CHECK (production_kind IN ('crop','livestock','animal_product','recovered_material'));

ALTER TABLE public_marketplace_demands DROP CONSTRAINT IF EXISTS public_marketplace_demands_production_kind_check;
ALTER TABLE public_marketplace_demands ADD CONSTRAINT public_marketplace_demands_production_kind_check
  CHECK (production_kind IN ('crop','livestock','animal_product','recovered_material'));

ALTER TABLE marketplace_orders DROP CONSTRAINT IF EXISTS marketplace_orders_production_kind_check;
ALTER TABLE marketplace_orders ADD CONSTRAINT marketplace_orders_production_kind_check
  CHECK (production_kind IN ('crop','livestock','animal_product','recovered_material'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='production_lots_recovered_stream_fk') THEN
    ALTER TABLE production_lots ADD CONSTRAINT production_lots_recovered_stream_fk
      FOREIGN KEY (tenant_id,recovered_from_material_stream_id)
      REFERENCES agri_material_streams(tenant_id,id) ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE agri_material_streams DROP CONSTRAINT IF EXISTS agri_material_streams_status_check;
ALTER TABLE agri_material_streams ADD CONSTRAINT agri_material_streams_status_check CHECK (status IN (
  'identified','assessed','available','reserved','partially_sold','partially_processed',
  'sold','processed','recovered','disposed','closed'
));

CREATE TABLE IF NOT EXISTS agri_recovery_transformations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  material_stream_id uuid NOT NULL,
  assessment_id uuid NOT NULL,
  output_lot_id uuid NOT NULL,
  input_quantity numeric(16,3) NOT NULL CHECK (input_quantity > 0),
  added_inputs_quantity numeric(16,3) NOT NULL DEFAULT 0 CHECK (added_inputs_quantity >= 0),
  output_quantity numeric(16,3) NOT NULL CHECK (output_quantity > 0),
  residual_quantity numeric(16,3) NOT NULL DEFAULT 0 CHECK (residual_quantity >= 0),
  unit text NOT NULL,
  process_code text NOT NULL CHECK (process_code IN (
    'sorting_grading','cleaning','drying','milling','pressing','fermentation','composting',
    'anaerobic_digestion','pelletizing','packing','other'
  )),
  process_description text NOT NULL CHECK (length(trim(process_description)) BETWEEN 5 AND 2000),
  processor_name text,
  processed_at timestamptz NOT NULL DEFAULT now(),
  evidence_url text CHECK (evidence_url IS NULL OR evidence_url ~* '^https://'),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('planned','completed','cancelled')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,output_lot_id),
  FOREIGN KEY (tenant_id,material_stream_id) REFERENCES agri_material_streams(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assessment_id) REFERENCES agri_recovery_assessments(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,output_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,assessment_id),
  CHECK (input_quantity + added_inputs_quantity = output_quantity + residual_quantity)
);

CREATE TABLE IF NOT EXISTS agri_recovered_product_controls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  transformation_id uuid NOT NULL,
  output_lot_id uuid NOT NULL,
  intended_use text NOT NULL CHECK (intended_use IN ('food','feed','industrial')),
  quality_class text CHECK (quality_class IS NULL OR quality_class IN ('food_grade_candidate','feed_grade_candidate','industrial_candidate','non_food','contaminated')),
  review_status text NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review','approved','rejected')),
  evidence_url text CHECK (evidence_url IS NULL OR evidence_url ~* '^https://'),
  test_or_certificate_reference text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,output_lot_id),
  FOREIGN KEY (tenant_id,transformation_id) REFERENCES agri_recovery_transformations(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,output_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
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
  source_type text NOT NULL DEFAULT 'company_website' CHECK (source_type IN (
    'public_registry','trade_association','company_website','trade_statistics_signal',
    'licensed_directory','referral','other'
  )),
  source_name text NOT NULL,
  source_url text NOT NULL CHECK (source_url ~* '^https://'),
  source_checked_at timestamptz NOT NULL DEFAULT now(),
  next_review_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN (
    'unverified','evidence_review','verified','rejected'
  )),
  commercial_readiness text NOT NULL DEFAULT 'identity_only' CHECK (commercial_readiness IN ('identity_only','commercially_qualified')),
  commercial_evidence_url text CHECK (commercial_evidence_url IS NULL OR commercial_evidence_url ~* '^https://'),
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

-- Public business-directory evidence is kept as a sourcing lead, never as a verified buyer.
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS source_external_id text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS source_data_period text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS source_published_on date;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS source_license text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS denue_clee text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS public_phone text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS public_email text;
ALTER TABLE agri_buyer_sourcing_leads ADD COLUMN IF NOT EXISTS address_text text;
CREATE UNIQUE INDEX IF NOT EXISTS agri_buyer_sourcing_external_identity_idx
  ON agri_buyer_sourcing_leads(tenant_id,source_type,source_external_id)
  WHERE source_external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS agri_trade_signal_cache (
  cache_key text PRIMARY KEY,
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  stale_until timestamptz NOT NULL,
  source_url text NOT NULL,
  last_error text,
  CHECK (expires_at >= fetched_at),
  CHECK (stale_until >= expires_at)
);

-- A transformation is a database-enforced inventory transaction.
-- It validates the approved route and quality class, consumes available input exactly once,
-- creates the pending output-quality control, and appends the traceability/audit records.
CREATE OR REPLACE FUNCTION nodaltra_guard_recovery_transformation_insert() RETURNS trigger
LANGUAGE plpgsql AS $nodaltra$
DECLARE
  src agri_material_streams%ROWTYPE;
  assessment agri_recovery_assessments%ROWTYPE;
  output_lot production_lots%ROWTYPE;
  intended text;
  remaining numeric(16,3);
BEGIN
  SELECT * INTO src
  FROM agri_material_streams
  WHERE tenant_id=NEW.tenant_id AND id=NEW.material_stream_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material stream % was not found in tenant %.',NEW.material_stream_id,NEW.tenant_id;
  END IF;

  SELECT * INTO assessment
  FROM agri_recovery_assessments
  WHERE tenant_id=NEW.tenant_id AND id=NEW.assessment_id AND material_stream_id=NEW.material_stream_id
  FOR UPDATE;
  IF NOT FOUND OR assessment.suitability_status<>'approved' THEN
    RAISE EXCEPTION 'An approved recovery assessment for this material stream is required.';
  END IF;

  IF NEW.unit<>src.unit THEN
    RAISE EXCEPTION 'Transformation unit must match the source material stream unit.';
  END IF;
  IF NEW.input_quantity>src.available_quantity THEN
    RAISE EXCEPTION 'Transformation input quantity exceeds the unreserved material stream balance.';
  END IF;

  IF assessment.route_code IN ('direct_food_sale','food_processing') THEN
    IF src.safety_status<>'approved_food' OR src.reviewed_quality_class<>'food_grade_candidate' THEN
      RAISE EXCEPTION 'Food recovery requires reviewed food safety and quality approval.';
    END IF;
    intended:='food';
  ELSIF assessment.route_code='animal_feed' THEN
    IF src.safety_status<>'approved_feed' OR src.reviewed_quality_class<>'feed_grade_candidate' THEN
      RAISE EXCEPTION 'Feed recovery requires reviewed feed safety and quality approval.';
    END IF;
    intended:='feed';
  ELSIF assessment.route_code IN ('industrial_ingredient','compost_soil_amendment','anaerobic_digestion','bioenergy','material_recycling') THEN
    IF src.safety_status<>'approved_industrial' OR src.reviewed_quality_class NOT IN ('industrial_candidate','non_food') THEN
      RAISE EXCEPTION 'Industrial recovery requires reviewed industrial suitability and quality approval.';
    END IF;
    intended:='industrial';
  ELSE
    RAISE EXCEPTION 'This recovery route does not produce a saleable recovered material.';
  END IF;

  SELECT * INTO output_lot
  FROM production_lots
  WHERE tenant_id=NEW.tenant_id AND id=NEW.output_lot_id
  FOR UPDATE;
  IF NOT FOUND
     OR output_lot.production_kind<>'recovered_material'
     OR output_lot.recovered_from_material_stream_id<>NEW.material_stream_id
     OR output_lot.status<>'in_production'
     OR output_lot.available_quantity<>0
     OR output_lot.actual_quantity<>NEW.output_quantity
     OR output_lot.unit<>NEW.unit
  THEN
    RAISE EXCEPTION 'Transformation output lot must be a quarantined recovered-material lot linked to the same stream and output quantity.';
  END IF;

  RETURN NEW;
END $nodaltra$;

CREATE OR REPLACE FUNCTION nodaltra_apply_recovery_transformation() RETURNS trigger
LANGUAGE plpgsql AS $nodaltra$
DECLARE
  src agri_material_streams%ROWTYPE;
  assessment agri_recovery_assessments%ROWTYPE;
  intended text;
  remaining numeric(16,3);
BEGIN
  UPDATE agri_material_streams
  SET available_quantity=available_quantity-NEW.input_quantity,
      status=CASE WHEN available_quantity-NEW.input_quantity=0 THEN 'processed' ELSE 'partially_processed' END,
      updated_by=NEW.created_by,
      updated_at=now()
  WHERE tenant_id=NEW.tenant_id AND id=NEW.material_stream_id
    AND available_quantity>=NEW.input_quantity
  RETURNING * INTO src;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material stream balance changed before transformation could be committed.';
  END IF;

  SELECT * INTO assessment
  FROM agri_recovery_assessments
  WHERE tenant_id=NEW.tenant_id AND id=NEW.assessment_id;

  intended:=CASE
    WHEN assessment.route_code IN ('direct_food_sale','food_processing') THEN 'food'
    WHEN assessment.route_code='animal_feed' THEN 'feed'
    ELSE 'industrial'
  END;

  INSERT INTO agri_recovered_product_controls(tenant_id,transformation_id,output_lot_id,intended_use)
  VALUES(NEW.tenant_id,NEW.id,NEW.output_lot_id,intended);

  INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id)
  VALUES(NEW.tenant_id,NEW.output_lot_id,'material_recovered',
    jsonb_build_object(
      'sourceMaterialStreamId',NEW.material_stream_id,
      'sourceProductionLotId',src.production_lot_id,
      'sourceLossIncidentId',src.source_loss_incident_id,
      'transformationId',NEW.id,
      'inputQuantity',NEW.input_quantity,
      'outputQuantity',NEW.output_quantity,
      'residualQuantity',NEW.residual_quantity,
      'unit',NEW.unit,
      'intendedUse',intended,
      'outputSafetyStatus','pending_review'
    ),NEW.created_by);

  INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details)
  VALUES(NEW.tenant_id,NEW.created_by,'recovery_transformation','production_lot',NEW.output_lot_id,
    jsonb_build_object(
      'transformationId',NEW.id,
      'materialStreamId',NEW.material_stream_id,
      'assessmentId',NEW.assessment_id,
      'inputQuantity',NEW.input_quantity,
      'outputQuantity',NEW.output_quantity,
      'residualQuantity',NEW.residual_quantity,
      'unit',NEW.unit
    ));

  RETURN NEW;
END $nodaltra$;

DROP TRIGGER IF EXISTS nodaltra_recovery_transformation_guard ON agri_recovery_transformations;
CREATE TRIGGER nodaltra_recovery_transformation_guard
  BEFORE INSERT ON agri_recovery_transformations
  FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_recovery_transformation_insert();

DROP TRIGGER IF EXISTS nodaltra_recovery_transformation_apply ON agri_recovery_transformations;
CREATE TRIGGER nodaltra_recovery_transformation_apply
  AFTER INSERT ON agri_recovery_transformations
  FOR EACH ROW EXECUTE FUNCTION nodaltra_apply_recovery_transformation();

CREATE OR REPLACE FUNCTION nodaltra_reject_recovery_transformation_mutation() RETURNS trigger
LANGUAGE plpgsql AS $nodaltra$
BEGIN
  RAISE EXCEPTION 'Recovery transformation records are immutable; append a corrective event instead.';
END $nodaltra$;

DROP TRIGGER IF EXISTS nodaltra_recovery_transformation_immutable ON agri_recovery_transformations;
CREATE TRIGGER nodaltra_recovery_transformation_immutable
  BEFORE UPDATE OR DELETE ON agri_recovery_transformations
  FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_recovery_transformation_mutation();

CREATE INDEX IF NOT EXISTS agri_recovery_assessments_stream_idx
  ON agri_recovery_assessments(tenant_id,material_stream_id,created_at DESC);
CREATE INDEX IF NOT EXISTS agri_recovery_transformations_stream_idx
  ON agri_recovery_transformations(tenant_id,material_stream_id,processed_at DESC);
CREATE INDEX IF NOT EXISTS agri_buyer_sourcing_country_status_idx
  ON agri_buyer_sourcing_leads(tenant_id,country_code,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS agri_buyer_sourcing_hs_idx
  ON agri_buyer_sourcing_leads USING gin(hs_codes);
CREATE INDEX IF NOT EXISTS agri_buyer_sourcing_review_idx
  ON agri_buyer_sourcing_leads(tenant_id,next_review_at,status);

-- Database-level guard: recovered output cannot become saleable inventory until its
-- independent output-quality control has been approved. This also blocks direct/manual
-- lot state changes that bypass the application API.
CREATE OR REPLACE FUNCTION nodaltra_guard_recovered_product_inventory() RETURNS trigger
LANGUAGE plpgsql AS $nodaltra$
BEGIN
  IF NEW.production_kind='recovered_material'
     AND (
       NEW.available_quantity > 0
       OR NEW.status IN ('ready','harvested','stored','partially_reserved','sold')
     )
     AND NOT EXISTS (
       SELECT 1
       FROM agri_recovered_product_controls c
       WHERE c.tenant_id=NEW.tenant_id
         AND c.output_lot_id=NEW.id
         AND c.review_status='approved'
     )
  THEN
    RAISE EXCEPTION 'Recovered product lot % cannot become saleable before independent output-quality approval.',NEW.id;
  END IF;
  RETURN NEW;
END $nodaltra$;

DROP TRIGGER IF EXISTS nodaltra_recovered_product_inventory_guard ON production_lots;
CREATE TRIGGER nodaltra_recovered_product_inventory_guard
  BEFORE INSERT OR UPDATE OF production_kind,status,available_quantity
  ON production_lots
  FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_recovered_product_inventory();

-- Material events extend the existing lot traceability ledger.
ALTER TABLE traceability_events DROP CONSTRAINT IF EXISTS traceability_events_event_type_check;
ALTER TABLE traceability_events ADD CONSTRAINT traceability_events_event_type_check CHECK (event_type IN (
  'lot_created','production_update','harvested','graded','stored','offer_published','reserved',
  'packed','dispatched','temperature_excursion','received','loss_recorded','corrected','material_recovered'
));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'agri_material_streams','agri_recovery_assessments','agri_recovery_transformations',
    'agri_recovered_product_controls','agri_buyer_sourcing_leads'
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

ALTER TABLE agri_trade_signal_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE agri_trade_signal_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shared_or_tenant ON agri_trade_signal_cache;
CREATE POLICY shared_or_tenant ON agri_trade_signal_cache
  USING (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id());

-- First output-quality decision is immutable. Later recalls/nonconformities require a
-- separate hold/recall lifecycle rather than rewriting the evidence behind an offer.
CREATE OR REPLACE FUNCTION nodaltra_guard_recovered_product_review_immutability() RETURNS trigger
LANGUAGE plpgsql AS $nodaltra$
BEGIN
  IF OLD.review_status <> 'pending_review' THEN
    RAISE EXCEPTION 'Recovered product quality decision is immutable; use the nonconformance/recall workflow for a later issue.';
  END IF;
  RETURN NEW;
END $nodaltra$;

DROP TRIGGER IF EXISTS nodaltra_recovered_product_review_immutable ON agri_recovered_product_controls;
CREATE TRIGGER nodaltra_recovered_product_review_immutable
  BEFORE UPDATE ON agri_recovered_product_controls
  FOR EACH ROW EXECUTE FUNCTION nodaltra_guard_recovered_product_review_immutability();

-- Safety approvals must have a reviewer, timestamp, evidence and matching intended-use class.
ALTER TABLE agri_material_streams
  DROP CONSTRAINT IF EXISTS agri_material_streams_safety_evidence_check;
ALTER TABLE agri_material_streams
  ADD CONSTRAINT agri_material_streams_safety_evidence_check CHECK (
    safety_status NOT IN ('approved_food','approved_feed','approved_industrial')
    OR (
      safety_reviewed_by IS NOT NULL
      AND safety_reviewed_at IS NOT NULL
      AND evidence_url IS NOT NULL
      AND (
        (safety_status='approved_food' AND reviewed_quality_class='food_grade_candidate')
        OR (safety_status='approved_feed' AND reviewed_quality_class='feed_grade_candidate')
        OR (safety_status='approved_industrial' AND reviewed_quality_class IN ('industrial_candidate','non_food'))
      )
    )
  );

ALTER TABLE agri_recovered_product_controls
  DROP CONSTRAINT IF EXISTS agri_recovered_product_controls_approval_evidence_check;
ALTER TABLE agri_recovered_product_controls
  ADD CONSTRAINT agri_recovered_product_controls_approval_evidence_check CHECK (
    review_status<>'approved'
    OR (
      quality_class IS NOT NULL
      AND evidence_url IS NOT NULL
      AND test_or_certificate_reference IS NOT NULL
      AND reviewed_by IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND (
        (intended_use='food' AND quality_class='food_grade_candidate')
        OR (intended_use='feed' AND quality_class='feed_grade_candidate')
        OR (intended_use='industrial' AND quality_class IN ('industrial_candidate','non_food'))
      )
    )
  );

CREATE TABLE IF NOT EXISTS agri_directory_search_cache (
  cache_key text PRIMARY KEY,
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  stale_until timestamptz NOT NULL,
  source_url text NOT NULL CHECK (source_url ~* '^https://'),
  last_error text,
  CHECK (expires_at >= fetched_at),
  CHECK (stale_until >= expires_at)
);
ALTER TABLE agri_directory_search_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE agri_directory_search_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shared_or_tenant ON agri_directory_search_cache;
CREATE POLICY shared_or_tenant ON agri_directory_search_cache
  USING (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id())
  WITH CHECK (tenant_id IS NULL OR tenant_id = nodaltra_current_tenant_id());

-- New buyer records cannot be verified or commercially qualified without the corresponding evidence.
-- NOT VALID preserves historical rows while enforcing the rule for new writes and updates.
ALTER TABLE agri_buyer_sourcing_leads
  DROP CONSTRAINT IF EXISTS agri_buyer_lead_identity_evidence_check;
ALTER TABLE agri_buyer_sourcing_leads
  ADD CONSTRAINT agri_buyer_lead_identity_evidence_check CHECK (
    verification_status<>'verified'
    OR (verification_evidence_url IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  ) NOT VALID;
ALTER TABLE agri_buyer_sourcing_leads
  DROP CONSTRAINT IF EXISTS agri_buyer_lead_commercial_evidence_check;
ALTER TABLE agri_buyer_sourcing_leads
  ADD CONSTRAINT agri_buyer_lead_commercial_evidence_check CHECK (
    commercial_readiness<>'commercially_qualified'
    OR commercial_evidence_url IS NOT NULL
  ) NOT VALID;

ALTER TABLE buyers
  DROP CONSTRAINT IF EXISTS buyers_identity_evidence_check;
ALTER TABLE buyers
  ADD CONSTRAINT buyers_identity_evidence_check CHECK (
    verification_status<>'verified'
    OR (verification_evidence_url IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
  ) NOT VALID;
ALTER TABLE buyers
  DROP CONSTRAINT IF EXISTS buyers_commercial_evidence_check;
ALTER TABLE buyers
  ADD CONSTRAINT buyers_commercial_evidence_check CHECK (
    commercial_readiness<>'commercially_qualified'
    OR commercial_evidence_url IS NOT NULL
  ) NOT VALID;

-- Existing buyer identity verification is deliberately not promoted to commercial qualification.
