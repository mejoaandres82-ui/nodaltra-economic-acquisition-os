-- NODALTRA Network OS — statewide Querétaro actor and relationship network.
-- Profiles and needs/capabilities are private unless explicitly shared.
-- Contact data is isolated from the directory and has independent RLS.

CREATE TABLE IF NOT EXISTS network_municipalities (
  municipality text PRIMARY KEY,
  region_code text NOT NULL,
  region_label text NOT NULL,
  sort_order smallint NOT NULL
);

INSERT INTO network_municipalities(municipality,region_code,region_label,sort_order) VALUES
('Querétaro','QRO','Querétaro',1),
('Corregidora','QRO','Querétaro',2),
('Huimilpan','QRO','Querétaro',3),
('El Marqués','QRO','Querétaro',4),
('San Juan del Río','SJR','San Juan del Río',5),
('Pedro Escobedo','SJR','San Juan del Río',6),
('Amealco de Bonfil','SJR','San Juan del Río',7),
('Tequisquiapan','SJR','San Juan del Río',8),
('Cadereyta de Montes','CAD','Cadereyta',9),
('Colón','CAD','Cadereyta',10),
('Ezequiel Montes','CAD','Cadereyta',11),
('Peñamiller','CAD','Cadereyta',12),
('San Joaquín','CAD','Cadereyta',13),
('Tolimán','CAD','Cadereyta',14),
('Jalpan de Serra','JAL','Jalpan',15),
('Arroyo Seco','JAL','Jalpan',16),
('Landa de Matamoros','JAL','Jalpan',17),
('Pinal de Amoles','JAL','Jalpan',18)
ON CONFLICT(municipality) DO UPDATE SET
 region_code=EXCLUDED.region_code,
 region_label=EXCLUDED.region_label,
 sort_order=EXCLUDED.sort_order;

CREATE TABLE IF NOT EXISTS network_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK(entity_type IN (
    'producer','livestock_producer','mixed_producer','cooperative','ejido','association',
    'supplier','buyer','processor','distributor','wholesaler','logistics_provider',
    'storage_provider','technical_advisor','veterinary_service','research_center',
    'institution','financial_service','machinery_provider','other'
  )),
  producer_id uuid,
  buyer_id uuid,
  display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 2 AND 180),
  legal_name text,
  website text,
  state text NOT NULL DEFAULT 'Querétaro',
  municipality text NOT NULL,
  locality text,
  size_band text NOT NULL DEFAULT 'unknown'
    CHECK(size_band IN ('micro','small','medium','large','collective','public','unknown')),
  sector_focus text[] NOT NULL DEFAULT '{}',
  commodities text[] NOT NULL DEFAULT '{}',
  description text,
  origin_type text NOT NULL DEFAULT 'manual'
    CHECK(origin_type IN ('manual','referral','public_directory','operator_import','self_registration')),
  source_name text,
  source_url text,
  source_checked_at timestamptz,
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK(verification_status IN ('unverified','pending','verified','rejected')),
  visibility text NOT NULL DEFAULT 'private'
    CHECK(visibility IN ('private','network','public')),
  contact_visibility text NOT NULL DEFAULT 'request_only'
    CHECK(contact_visibility IN ('private','request_only','network','public')),
  notes text,
  created_by uuid,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,producer_id) REFERENCES producers(tenant_id,id) ON DELETE CASCADE,
  FOREIGN KEY(tenant_id,buyer_id) REFERENCES buyers(tenant_id,id) ON DELETE CASCADE,
  CHECK(producer_id IS NULL OR buyer_id IS NULL),
  CHECK(source_url IS NULL OR source_url ~* '^https://')
);

CREATE UNIQUE INDEX IF NOT EXISTS network_entity_producer_link_idx
  ON network_entities(tenant_id,producer_id) WHERE producer_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS network_entity_buyer_link_idx
  ON network_entities(tenant_id,buyer_id) WHERE buyer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS network_entities_lookup_idx
  ON network_entities(tenant_id,entity_type,municipality,created_at DESC);
CREATE INDEX IF NOT EXISTS network_entities_directory_idx
  ON network_entities(visibility,entity_type,municipality)
  WHERE visibility IN ('network','public');

CREATE TABLE IF NOT EXISTS network_entity_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  entity_id uuid NOT NULL,
  contact_name text,
  email text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,entity_id),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES network_entities(tenant_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS network_capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  entity_id uuid NOT NULL,
  category text NOT NULL CHECK(category IN (
    'production','inputs','machinery','technical_assistance','veterinary','storage','packing','processing',
    'transport','financing','market_access','water_irrigation','labor','training','other'
  )),
  title text NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 180),
  commodity text,
  description text,
  capacity_quantity numeric(14,3) CHECK(capacity_quantity IS NULL OR capacity_quantity>=0),
  unit text,
  municipality text,
  service_area text[] NOT NULL DEFAULT '{}',
  share_scope text NOT NULL DEFAULT 'private' CHECK(share_scope IN ('private','network','public')),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES network_entities(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS network_capabilities_match_idx
  ON network_capabilities(category,commodity,municipality,status);

CREATE TABLE IF NOT EXISTS network_needs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  entity_id uuid NOT NULL,
  category text NOT NULL CHECK(category IN (
    'production','inputs','machinery','technical_assistance','veterinary','storage','packing','processing',
    'transport','financing','market_access','water_irrigation','labor','training','other'
  )),
  title text NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 180),
  commodity text,
  description text,
  quantity numeric(14,3) CHECK(quantity IS NULL OR quantity>0),
  unit text,
  municipality text,
  urgency text NOT NULL DEFAULT 'normal' CHECK(urgency IN ('low','normal','high','urgent')),
  share_scope text NOT NULL DEFAULT 'private' CHECK(share_scope IN ('private','network','public')),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','fulfilled','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES network_entities(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS network_needs_match_idx
  ON network_needs(category,commodity,municipality,status);

CREATE TABLE IF NOT EXISTS network_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  source_entity_id uuid NOT NULL,
  target_entity_id uuid NOT NULL,
  target_tenant_id uuid NOT NULL,
  target_name_snapshot text NOT NULL,
  relationship_type text NOT NULL CHECK(relationship_type IN (
    'producer_of','supplier_to','buys_from','advises','transports_for','stores_for',
    'member_of','cooperates_with','refers_to','other'
  )),
  status text NOT NULL DEFAULT 'prospect'
    CHECK(status IN ('prospect','contacted','connected','declined','inactive')),
  notes text,
  created_by uuid,
  last_contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,source_entity_id) REFERENCES network_entities(tenant_id,id) ON DELETE CASCADE,
  CHECK(source_entity_id<>target_entity_id)
);
CREATE INDEX IF NOT EXISTS network_relationships_pipeline_idx
  ON network_relationships(tenant_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS network_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES saas_tenants(id) ON DELETE CASCADE,
  entity_id uuid,
  relationship_id uuid,
  title text NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 180),
  channel text NOT NULL DEFAULT 'call' CHECK(channel IN ('call','whatsapp','email','visit','meeting','other')),
  priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','done','cancelled')),
  due_at timestamptz,
  notes text,
  outcome text,
  created_by uuid,
  completed_by uuid,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES network_entities(tenant_id,id) ON DELETE CASCADE,
  FOREIGN KEY(tenant_id,relationship_id) REFERENCES network_relationships(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS network_followups_queue_idx
  ON network_followups(tenant_id,status,due_at ASC NULLS LAST);

-- Idempotent backfill of all current workspace actors. Contacts are separate.
INSERT INTO network_entities(
  tenant_id,entity_type,producer_id,display_name,legal_name,state,municipality,locality,
  verification_status,visibility,contact_visibility,origin_type,created_at,updated_at
)
SELECT p.tenant_id,
  CASE p.producer_type
    WHEN 'livestock' THEN 'livestock_producer'
    WHEN 'mixed' THEN 'mixed_producer'
    ELSE 'producer'
  END,
  p.id,p.display_name,p.legal_name,p.state,p.municipality,p.locality,p.verification_status,
  'private','request_only','manual',p.created_at,p.updated_at
FROM producers p
WHERE NOT EXISTS(
  SELECT 1 FROM network_entities n WHERE n.tenant_id=p.tenant_id AND n.producer_id=p.id
);

INSERT INTO network_entities(
  tenant_id,entity_type,buyer_id,display_name,legal_name,state,municipality,
  verification_status,visibility,contact_visibility,origin_type,created_at,updated_at
)
SELECT b.tenant_id,'buyer',b.id,b.display_name,b.legal_name,b.state,b.municipality,
  b.verification_status,'private','request_only','manual',b.created_at,b.updated_at
FROM buyers b
WHERE NOT EXISTS(
  SELECT 1 FROM network_entities n WHERE n.tenant_id=b.tenant_id AND n.buyer_id=b.id
);

INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone)
SELECT p.tenant_id,n.id,NULL,p.email,p.phone
FROM producers p
JOIN network_entities n ON n.tenant_id=p.tenant_id AND n.producer_id=p.id
WHERE NOT EXISTS(
  SELECT 1 FROM network_entity_contacts c WHERE c.tenant_id=p.tenant_id AND c.entity_id=n.id
);

INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone)
SELECT b.tenant_id,n.id,b.contact_name,b.email,b.phone
FROM buyers b
JOIN network_entities n ON n.tenant_id=b.tenant_id AND n.buyer_id=b.id
WHERE NOT EXISTS(
  SELECT 1 FROM network_entity_contacts c WHERE c.tenant_id=b.tenant_id AND c.entity_id=n.id
);

ALTER TABLE network_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_entities FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS network_directory_read ON network_entities;
CREATE POLICY network_directory_read ON network_entities
  USING(tenant_id=nodaltra_current_tenant_id() OR visibility IN ('network','public'))
  WITH CHECK(tenant_id=nodaltra_current_tenant_id());

ALTER TABLE network_entity_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_entity_contacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS network_entity_contacts_read ON network_entity_contacts;
CREATE POLICY network_entity_contacts_read ON network_entity_contacts
  USING(tenant_id=nodaltra_current_tenant_id() OR EXISTS(
    SELECT 1 FROM network_entities e
    WHERE e.tenant_id=network_entity_contacts.tenant_id
      AND e.id=network_entity_contacts.entity_id
      AND e.visibility IN ('network','public')
      AND e.contact_visibility IN ('network','public')
  ))
  WITH CHECK(tenant_id=nodaltra_current_tenant_id());

ALTER TABLE network_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_capabilities FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS network_resources_read ON network_capabilities;
CREATE POLICY network_resources_read ON network_capabilities
  USING(tenant_id=nodaltra_current_tenant_id() OR (
    share_scope IN ('network','public') AND EXISTS(
      SELECT 1 FROM network_entities e
      WHERE e.tenant_id=network_capabilities.tenant_id
        AND e.id=network_capabilities.entity_id
        AND e.visibility IN ('network','public')
    )
  ))
  WITH CHECK(tenant_id=nodaltra_current_tenant_id());

ALTER TABLE network_needs ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_needs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS network_needs_read ON network_needs;
CREATE POLICY network_needs_read ON network_needs
  USING(tenant_id=nodaltra_current_tenant_id() OR (
    share_scope IN ('network','public') AND EXISTS(
      SELECT 1 FROM network_entities e
      WHERE e.tenant_id=network_needs.tenant_id
        AND e.id=network_needs.entity_id
        AND e.visibility IN ('network','public')
    )
  ))
  WITH CHECK(tenant_id=nodaltra_current_tenant_id());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['network_relationships','network_followups'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS network_tenant_isolation ON %I',t);
    EXECUTE format(
      'CREATE POLICY network_tenant_isolation ON %I USING(tenant_id=nodaltra_current_tenant_id()) WITH CHECK(tenant_id=nodaltra_current_tenant_id())',
      t
    );
  END LOOP;
END $$;
