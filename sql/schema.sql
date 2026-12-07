CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  city text NOT NULL DEFAULT 'Querétaro',
  state text NOT NULL DEFAULT 'Querétaro',
  country text NOT NULL DEFAULT 'MX',
  target_count integer NOT NULL DEFAULT 1000 CHECK (target_count > 0),
  segments text[] NOT NULL DEFAULT ARRAY['restaurants','producers','suppliers','allies'],
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  segment text NOT NULL CHECK (segment IN ('restaurants','producers','suppliers','allies')),
  city text NOT NULL DEFAULT 'Querétaro',
  state text NOT NULL DEFAULT 'Querétaro',
  country text NOT NULL DEFAULT 'MX',
  website text,
  instagram_handle text,
  public_email text,
  public_phone text,
  place_id text UNIQUE,
  source text NOT NULL DEFAULT 'operator',
  source_url text,
  source_checked_at timestamptz,
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','needs_review','verified','rejected')),
  relationship_status text NOT NULL DEFAULT 'new' CHECK (relationship_status IN ('new','researching','qualified','demo_invited','interested','affiliated','customer','partner','not_a_fit','do_not_contact')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screenings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  model text NOT NULL,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  fit_label text NOT NULL,
  rationale text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_information jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence numeric(4,3) NOT NULL DEFAULT 0.5,
  human_review_required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  body text NOT NULL,
  actor text NOT NULL DEFAULT 'system',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES campaigns(id),
  provider text NOT NULL,
  query text NOT NULL,
  segment text NOT NULL,
  status text NOT NULL DEFAULT 'started',
  result_count integer NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO campaigns (slug, name, target_count)
VALUES ('queretaro-1000', 'Querétaro Market Discovery — 1,000 organizations', 1000)
ON CONFLICT (slug) DO NOTHING;

CREATE INDEX IF NOT EXISTS organizations_segment_idx ON organizations(segment);
CREATE INDEX IF NOT EXISTS organizations_status_idx ON organizations(relationship_status);
CREATE INDEX IF NOT EXISTS screenings_org_idx ON screenings(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activities_org_idx ON activities(organization_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS automation_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  task_type text NOT NULL CHECK (task_type IN ('verify_record','prepare_demo','follow_up','onboarding')),
  title text NOT NULL,
  due_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS automation_tasks_due_idx ON automation_tasks(status,due_at);
