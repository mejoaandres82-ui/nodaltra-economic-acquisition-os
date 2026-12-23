-- Predictive agro-intelligence: tenant-scoped climate cache and auditable model runs.
-- Raw public climate observations are cached per tenant; recommendations and model
-- outputs are private to the tenant that requested them.

CREATE TABLE IF NOT EXISTS predictive_climate_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  location_key text NOT NULL,
  source_code text NOT NULL CHECK (source_code IN ('NASA_POWER_DAILY')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  payload jsonb NOT NULL,
  record_count integer NOT NULL CHECK (record_count >= 0),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  UNIQUE (tenant_id,location_key,source_code,start_date,end_date),
  CHECK (end_date >= start_date),
  CHECK (expires_at > fetched_at)
);

CREATE TABLE IF NOT EXISTS predictive_model_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  model_family text NOT NULL,
  model_version text NOT NULL,
  geography_type text NOT NULL CHECK (geography_type IN ('municipality','production_site','field_season')),
  municipality text NOT NULL,
  site_id uuid,
  season_id uuid,
  crop text,
  status text NOT NULL CHECK (status IN ('exploratory_regional','limited_data','validated_experimental','not_promoted','insufficient_data','failed')),
  output jsonb NOT NULL,
  source_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,site_id) REFERENCES production_sites(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS predictive_model_runs_append_only ON predictive_model_runs;
CREATE TRIGGER predictive_model_runs_append_only
BEFORE UPDATE OR DELETE ON predictive_model_runs
FOR EACH ROW EXECUTE FUNCTION nodaltra_reject_marketplace_event_mutation();

CREATE INDEX IF NOT EXISTS predictive_climate_cache_lookup_idx
  ON predictive_climate_cache(tenant_id,location_key,source_code,end_date DESC,expires_at);
CREATE INDEX IF NOT EXISTS predictive_runs_tenant_created_idx
  ON predictive_model_runs(tenant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS predictive_runs_tenant_municipality_idx
  ON predictive_model_runs(tenant_id,municipality,crop,created_at DESC);

ALTER TABLE predictive_climate_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictive_climate_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS predictive_climate_cache_tenant_isolation ON predictive_climate_cache;
CREATE POLICY predictive_climate_cache_tenant_isolation ON predictive_climate_cache
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE predictive_model_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictive_model_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS predictive_model_runs_tenant_isolation ON predictive_model_runs;
CREATE POLICY predictive_model_runs_tenant_isolation ON predictive_model_runs
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());
