-- Tenant-scoped, auditable producer harvest-planning scenarios.
CREATE TABLE IF NOT EXISTS harvest_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  scenario_name text NOT NULL CHECK (length(btrim(scenario_name)) BETWEEN 1 AND 120),
  season_id uuid,
  inputs jsonb NOT NULL CHECK (jsonb_typeof(inputs)='object'),
  results jsonb NOT NULL CHECK (jsonb_typeof(results)='object'),
  currency char(3) NOT NULL DEFAULT 'MXN' CHECK (currency='MXN'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,season_id) REFERENCES field_seasons(tenant_id,id) ON DELETE RESTRICT,
  UNIQUE (tenant_id,id)
);

CREATE INDEX IF NOT EXISTS harvest_scenarios_tenant_created_idx
  ON harvest_scenarios(tenant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS harvest_scenarios_tenant_season_idx
  ON harvest_scenarios(tenant_id,season_id,created_at DESC);

ALTER TABLE harvest_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE harvest_scenarios FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS harvest_scenarios_tenant_isolation ON harvest_scenarios;
CREATE POLICY harvest_scenarios_tenant_isolation ON harvest_scenarios
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_network_app') THEN
    EXECUTE 'GRANT SELECT, INSERT ON harvest_scenarios TO nodaltra_network_app';
  END IF;
END
$$;
