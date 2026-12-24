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


-- Shared public short-range forecast cache. Keyed by provider point, not tenant,
-- so multiple workspaces do not exceed MET Norway's same-location request interval.
CREATE TABLE IF NOT EXISTS predictive_weather_forecast_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES saas_tenants(id) ON DELETE SET NULL,
  location_key text NOT NULL,
  provider_code text NOT NULL CHECK (provider_code IN ('MET_NORWAY_LOCATIONFORECAST_2')),
  latitude numeric(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  elevation_m integer,
  model_updated_at timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  CHECK (expires_at > fetched_at)
);

-- Upgrade earlier tenant/altitude-specific weather-cache variants safely.
ALTER TABLE predictive_weather_forecast_cache ALTER COLUMN tenant_id DROP NOT NULL;
-- MET Norway's altitude parameter adjusts forecast temperature. Preserve it in
-- the cache key so two farms at the same coordinates but different elevations
-- cannot reuse one another's temperature-adjusted forecast.
UPDATE predictive_weather_forecast_cache
SET location_key=
  to_char(round(latitude,4),'FM999999990.0000')||':'||
  to_char(round(longitude,4),'FM999999990.0000')||':'||
  COALESCE(elevation_m::text,'surface-default');
WITH ranked AS (
  SELECT id,row_number() OVER (
    PARTITION BY location_key,provider_code ORDER BY fetched_at DESC,id
  ) AS row_rank
  FROM predictive_weather_forecast_cache
)
DELETE FROM predictive_weather_forecast_cache target
USING ranked WHERE target.id=ranked.id AND ranked.row_rank>1;
UPDATE predictive_weather_forecast_cache SET tenant_id=NULL;
ALTER TABLE predictive_weather_forecast_cache
  DROP CONSTRAINT IF EXISTS predictive_weather_forecast_cache_tenant_id_location_key_provider_code_key;
ALTER TABLE predictive_weather_forecast_cache
  DROP CONSTRAINT IF EXISTS predictive_weather_forecast_cache_location_key_provider_code_key;
ALTER TABLE predictive_weather_forecast_cache
  DROP CONSTRAINT IF EXISTS predictive_weather_forecast_cache_location_provider_unique;
ALTER TABLE predictive_weather_forecast_cache
  ADD CONSTRAINT predictive_weather_forecast_cache_location_provider_unique UNIQUE(location_key,provider_code);

DROP INDEX IF EXISTS predictive_weather_cache_expiry_idx;
CREATE INDEX predictive_weather_cache_expiry_idx
  ON predictive_weather_forecast_cache(expires_at);

ALTER TABLE predictive_weather_forecast_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictive_weather_forecast_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS predictive_weather_forecast_cache_tenant_isolation ON predictive_weather_forecast_cache;
DROP POLICY IF EXISTS predictive_weather_forecast_cache_public_or_tenant_readwrite ON predictive_weather_forecast_cache;
CREATE POLICY predictive_weather_forecast_cache_public_or_tenant_readwrite ON predictive_weather_forecast_cache
  USING (tenant_id IS NULL OR tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id IS NULL OR tenant_id=nodaltra_current_tenant_id());


-- Optional production application role. CI/local schemas may not provision this
-- managed role; when present, grant only the operations used by predictive repos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_network_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON predictive_climate_cache TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT ON predictive_model_runs TO nodaltra_network_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON predictive_weather_forecast_cache TO nodaltra_network_app';
  END IF;
END
$$;
