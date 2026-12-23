-- NODALTRA Agro outbound accounting connector.
-- No cross-database access: business mutations enqueue financial events in this tenant's own database.
BEGIN;

CREATE TABLE IF NOT EXISTS accounting_connector_connections (
  tenant_id uuid PRIMARY KEY REFERENCES saas_tenants(id) ON DELETE CASCADE,
  accountant_organization_id uuid NOT NULL,
  accountant_legal_entity_id uuid NOT NULL,
  token_ciphertext bytea,
  token_nonce bytea CHECK (token_nonce IS NULL OR octet_length(token_nonce)=12),
  token_auth_tag bytea CHECK (token_auth_tag IS NULL OR octet_length(token_auth_tag)=16),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  CHECK (status='revoked' OR (token_ciphertext IS NOT NULL AND token_nonce IS NOT NULL AND token_auth_tag IS NOT NULL)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_sync_at timestamptz
);

CREATE TABLE IF NOT EXISTS accounting_export_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_event_key text NOT NULL CHECK (length(source_event_key) BETWEEN 1 AND 180),
  source_type text NOT NULL,
  source_record_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'agro.input_purchase',
    'agro.loss_recorded',
    'agro.marketplace_settlement_issued',
    'agro.marketplace_payment_confirmed'
  )),
  occurred_at timestamptz NOT NULL,
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 240),
  transaction_date date NOT NULL,
  currency_code char(3) NOT NULL DEFAULT 'MXN' CHECK (currency_code='MXN'),
  amount_mxn numeric(20,6) NOT NULL CHECK (amount_mxn > 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  accountant_inbox_event_id uuid,
  accountant_economic_event_id uuid,
  accountant_transaction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,source_event_key)
);

CREATE INDEX IF NOT EXISTS ix_accounting_export_outbox_pending
  ON accounting_export_outbox (tenant_id,status,created_at)
  WHERE status IN ('pending','failed');

ALTER TABLE accounting_connector_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_connector_connections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON accounting_connector_connections;
CREATE POLICY tenant_isolation ON accounting_connector_connections
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

ALTER TABLE accounting_export_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_export_outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON accounting_export_outbox;
CREATE POLICY tenant_isolation ON accounting_export_outbox
  USING (tenant_id=nodaltra_current_tenant_id())
  WITH CHECK (tenant_id=nodaltra_current_tenant_id());

COMMIT;
