-- Field-scale predictive evidence for NODALTRA Agro.
-- This migration stores provenance-bearing observations; it does not enable any
-- parcel or herd prediction until independent outcomes and validation exist.

CREATE TABLE IF NOT EXISTS nodaltra_field_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  site_id uuid NOT NULL,
  season_id uuid NOT NULL,
  geometry_geojson jsonb NOT NULL,
  boundary_area_ha numeric(14,5) NOT NULL CHECK (boundary_area_ha > 0),
  coordinate_reference text NOT NULL DEFAULT 'EPSG:4326' CHECK (coordinate_reference = 'EPSG:4326'),
  boundary_sha256 text NOT NULL CHECK (boundary_sha256 ~ '^[0-9a-f]{64}$'),
  source_class text NOT NULL CHECK (source_class IN ('producer_gps_walk','producer_geojson','surveyed_boundary','digitized_from_official_map','other')),
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','verified','rejected','superseded')),
  source_reference text,
  submitted_by uuid,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT,
  CHECK (COALESCE(geometry_geojson->>'type','') IN ('Polygon','MultiPolygon')),
  CHECK (COALESCE(jsonb_typeof(geometry_geojson->'coordinates'),'null')='array'),
  CHECK (review_status <> 'verified' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS nodaltra_field_boundary_verified_season_uq
  ON nodaltra_field_boundaries(tenant_id,season_id)
  WHERE review_status='verified';

CREATE INDEX IF NOT EXISTS nodaltra_field_boundaries_site_idx
  ON nodaltra_field_boundaries(tenant_id,site_id,created_at DESC);

CREATE TABLE IF NOT EXISTS nodaltra_field_soil_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  boundary_id uuid NOT NULL,
  sample_code text NOT NULL,
  sampled_at date NOT NULL,
  layer_top_cm numeric(8,2) NOT NULL CHECK (layer_top_cm >= 0),
  layer_bottom_cm numeric(8,2) NOT NULL CHECK (layer_bottom_cm > layer_top_cm),
  texture_class text,
  sand_pct numeric(5,2) CHECK (sand_pct IS NULL OR sand_pct BETWEEN 0 AND 100),
  silt_pct numeric(5,2) CHECK (silt_pct IS NULL OR silt_pct BETWEEN 0 AND 100),
  clay_pct numeric(5,2) CHECK (clay_pct IS NULL OR clay_pct BETWEEN 0 AND 100),
  bulk_density_g_cm3 numeric(6,3) CHECK (bulk_density_g_cm3 IS NULL OR bulk_density_g_cm3 BETWEEN 0.3 AND 2.5),
  field_capacity_v_v numeric(6,4) CHECK (field_capacity_v_v IS NULL OR field_capacity_v_v BETWEEN 0 AND 1),
  wilting_point_v_v numeric(6,4) CHECK (wilting_point_v_v IS NULL OR wilting_point_v_v BETWEEN 0 AND 1),
  saturated_hydraulic_conductivity_mm_day numeric(12,4) CHECK (saturated_hydraulic_conductivity_mm_day IS NULL OR saturated_hydraulic_conductivity_mm_day >= 0),
  organic_matter_pct numeric(6,3) CHECK (organic_matter_pct IS NULL OR organic_matter_pct BETWEEN 0 AND 100),
  salinity_ec_ds_m numeric(8,4) CHECK (salinity_ec_ds_m IS NULL OR salinity_ec_ds_m >= 0),
  sampling_method text NOT NULL CHECK (sampling_method IN ('laboratory','field_kit','producer_report','soilgrids_proxy','other')),
  source_class text NOT NULL CHECK (source_class IN ('measured','official_lab','producer_report','public_gridded_estimate')),
  evidence_url text,
  submitted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,boundary_id) REFERENCES nodaltra_field_boundaries(tenant_id,id) ON DELETE RESTRICT,
  CHECK (field_capacity_v_v IS NULL OR wilting_point_v_v IS NULL OR field_capacity_v_v > wilting_point_v_v),
  CHECK (
    sand_pct IS NULL OR silt_pct IS NULL OR clay_pct IS NULL
    OR abs((sand_pct+silt_pct+clay_pct)-100) <= 2.0
  )
);

CREATE INDEX IF NOT EXISTS nodaltra_field_soil_profiles_boundary_idx
  ON nodaltra_field_soil_profiles(tenant_id,boundary_id,sampled_at DESC,layer_top_cm);

CREATE TABLE IF NOT EXISTS nodaltra_satellite_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  boundary_id uuid NOT NULL,
  season_id uuid NOT NULL,
  provider_code text NOT NULL CHECK (provider_code IN ('sentinel_2_l2a')),
  provider_item_id text NOT NULL,
  acquired_at timestamptz NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  cloud_cover_pct numeric(5,2) CHECK (cloud_cover_pct IS NULL OR cloud_cover_pct BETWEEN 0 AND 100),
  valid_pixel_pct numeric(5,2) NOT NULL CHECK (valid_pixel_pct BETWEEN 0 AND 100),
  pixel_size_m numeric(6,2) NOT NULL CHECK (pixel_size_m > 0),
  ndvi_mean numeric(7,5) CHECK (ndvi_mean IS NULL OR ndvi_mean BETWEEN -1 AND 1),
  ndvi_median numeric(7,5) CHECK (ndvi_median IS NULL OR ndvi_median BETWEEN -1 AND 1),
  evi_mean numeric(7,5) CHECK (evi_mean IS NULL OR evi_mean BETWEEN -1 AND 1),
  ndre_mean numeric(7,5) CHECK (ndre_mean IS NULL OR ndre_mean BETWEEN -1 AND 1),
  ndwi_mean numeric(7,5) CHECK (ndwi_mean IS NULL OR ndwi_mean BETWEEN -1 AND 1),
  source_uri text NOT NULL,
  processing_version text NOT NULL,
  index_definitions jsonb NOT NULL,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,boundary_id,provider_code,provider_item_id,processing_version),
  FOREIGN KEY (tenant_id,boundary_id) REFERENCES nodaltra_field_boundaries(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_satellite_observations_season_date_idx
  ON nodaltra_satellite_observations(tenant_id,season_id,acquired_at DESC);

CREATE TABLE IF NOT EXISTS nodaltra_livestock_weight_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  subject_type text NOT NULL CHECK (subject_type IN ('individual','batch_average')),
  animal_id uuid,
  observed_at timestamptz NOT NULL,
  weight_kg numeric(12,3) NOT NULL CHECK (weight_kg > 0),
  measurement_method text NOT NULL CHECK (measurement_method IN ('platform_scale','portable_scale','certified_scale','tape_estimate','producer_record','other')),
  source_class text NOT NULL CHECK (source_class IN ('measured','verified_external_record','producer_report','estimated')),
  evidence_url text,
  operator_user_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,animal_id) REFERENCES livestock_animals(tenant_id,id) ON DELETE RESTRICT,
  CHECK (
    (subject_type='individual' AND animal_id IS NOT NULL)
    OR (subject_type='batch_average' AND animal_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS nodaltra_livestock_weight_lot_date_idx
  ON nodaltra_livestock_weight_observations(tenant_id,production_lot_id,observed_at);

CREATE INDEX IF NOT EXISTS nodaltra_livestock_weight_animal_date_idx
  ON nodaltra_livestock_weight_observations(tenant_id,animal_id,observed_at)
  WHERE animal_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS nodaltra_livestock_feed_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('offered','consumed','returned')),
  feed_name text NOT NULL,
  feed_batch_number text,
  quantity_kg numeric(14,3) NOT NULL CHECK (quantity_kg > 0),
  dry_matter_pct numeric(5,2) CHECK (dry_matter_pct IS NULL OR dry_matter_pct BETWEEN 0 AND 100),
  dry_matter_kg numeric(14,4) GENERATED ALWAYS AS (
    CASE WHEN dry_matter_pct IS NULL THEN NULL ELSE quantity_kg*dry_matter_pct/100 END
  ) STORED,
  crude_protein_pct numeric(5,2) CHECK (crude_protein_pct IS NULL OR crude_protein_pct BETWEEN 0 AND 100),
  metabolizable_energy_mj_kg_dm numeric(8,4) CHECK (metabolizable_energy_mj_kg_dm IS NULL OR metabolizable_energy_mj_kg_dm >= 0),
  total_cost_mxn numeric(14,2) CHECK (total_cost_mxn IS NULL OR total_cost_mxn >= 0),
  source_class text NOT NULL CHECK (source_class IN ('measured','feed_label','supplier_certificate','producer_report','estimated')),
  evidence_url text,
  operator_user_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_livestock_feed_lot_date_idx
  ON nodaltra_livestock_feed_events(tenant_id,production_lot_id,occurred_at);

CREATE TABLE IF NOT EXISTS nodaltra_livestock_census_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  production_lot_id uuid NOT NULL,
  observed_at timestamptz NOT NULL,
  head_count integer NOT NULL CHECK (head_count >= 0),
  deaths_since_previous integer NOT NULL DEFAULT 0 CHECK (deaths_since_previous >= 0),
  births_since_previous integer NOT NULL DEFAULT 0 CHECK (births_since_previous >= 0),
  entries_since_previous integer NOT NULL DEFAULT 0 CHECK (entries_since_previous >= 0),
  exits_since_previous integer NOT NULL DEFAULT 0 CHECK (exits_since_previous >= 0),
  source_class text NOT NULL CHECK (source_class IN ('physical_count','verified_register','producer_report','estimated')),
  evidence_url text,
  operator_user_id uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  FOREIGN KEY (tenant_id,production_lot_id) REFERENCES production_lots(tenant_id,id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nodaltra_livestock_census_lot_date_idx
  ON nodaltra_livestock_census_observations(tenant_id,production_lot_id,observed_at);

-- Field boundaries may progress from pending to verified. Measurement and
-- satellite evidence is append-only: corrections must be new observations.
DROP TRIGGER IF EXISTS nodaltra_field_soil_profiles_append_only ON nodaltra_field_soil_profiles;
CREATE TRIGGER nodaltra_field_soil_profiles_append_only
BEFORE UPDATE OR DELETE ON nodaltra_field_soil_profiles
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS nodaltra_satellite_observations_append_only ON nodaltra_satellite_observations;
CREATE TRIGGER nodaltra_satellite_observations_append_only
BEFORE UPDATE OR DELETE ON nodaltra_satellite_observations
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS nodaltra_livestock_weight_observations_append_only ON nodaltra_livestock_weight_observations;
CREATE TRIGGER nodaltra_livestock_weight_observations_append_only
BEFORE UPDATE OR DELETE ON nodaltra_livestock_weight_observations
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS nodaltra_livestock_feed_events_append_only ON nodaltra_livestock_feed_events;
CREATE TRIGGER nodaltra_livestock_feed_events_append_only
BEFORE UPDATE OR DELETE ON nodaltra_livestock_feed_events
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

DROP TRIGGER IF EXISTS nodaltra_livestock_census_observations_append_only ON nodaltra_livestock_census_observations;
CREATE TRIGGER nodaltra_livestock_census_observations_append_only
BEFORE UPDATE OR DELETE ON nodaltra_livestock_census_observations
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

ALTER TABLE nodaltra_field_boundaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_field_boundaries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_field_boundaries_tenant_isolation ON nodaltra_field_boundaries;
CREATE POLICY nodaltra_field_boundaries_tenant_isolation ON nodaltra_field_boundaries
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE nodaltra_field_soil_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_field_soil_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_field_soil_profiles_tenant_isolation ON nodaltra_field_soil_profiles;
CREATE POLICY nodaltra_field_soil_profiles_tenant_isolation ON nodaltra_field_soil_profiles
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE nodaltra_satellite_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_satellite_observations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_satellite_observations_tenant_isolation ON nodaltra_satellite_observations;
CREATE POLICY nodaltra_satellite_observations_tenant_isolation ON nodaltra_satellite_observations
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE nodaltra_livestock_weight_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_livestock_weight_observations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_livestock_weight_observations_tenant_isolation ON nodaltra_livestock_weight_observations;
CREATE POLICY nodaltra_livestock_weight_observations_tenant_isolation ON nodaltra_livestock_weight_observations
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE nodaltra_livestock_feed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_livestock_feed_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_livestock_feed_events_tenant_isolation ON nodaltra_livestock_feed_events;
CREATE POLICY nodaltra_livestock_feed_events_tenant_isolation ON nodaltra_livestock_feed_events
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE nodaltra_livestock_census_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nodaltra_livestock_census_observations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nodaltra_livestock_census_observations_tenant_isolation ON nodaltra_livestock_census_observations;
CREATE POLICY nodaltra_livestock_census_observations_tenant_isolation ON nodaltra_livestock_census_observations
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_network_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON nodaltra_field_boundaries TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON nodaltra_field_soil_profiles TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON nodaltra_satellite_observations TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON nodaltra_livestock_weight_observations TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON nodaltra_livestock_feed_events TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON nodaltra_livestock_census_observations TO nodaltra_network_app';
  END IF;
END
$$;
