-- PORTWAY SI: tenant-scoped RFQ, quote and audit schema.
-- STAGING ONLY. Do not apply until Access JWT, workspace membership,
-- tenant-isolation and role tests have passed in the target staging environment.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS pw_rfqs (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  route_study_id TEXT,
  organization_id TEXT,
  reference_code TEXT NOT NULL,
  title TEXT NOT NULL,
  cargo_description TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  equipment TEXT NOT NULL DEFAULT '',
  quantity REAL,
  quantity_unit TEXT NOT NULL DEFAULT '',
  requested_pickup_at TEXT NOT NULL DEFAULT '',
  response_due_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','ready_for_review','approved_to_send','sent_by_owner','responses_received','closed','cancelled')),
  created_by_subject TEXT NOT NULL,
  approved_by_subject TEXT NOT NULL DEFAULT '',
  approved_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference_code),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id,route_study_id) REFERENCES pw_route_studies(workspace_id,id),
  FOREIGN KEY(workspace_id,organization_id) REFERENCES pw_organizations(workspace_id,id)
);
CREATE INDEX IF NOT EXISTS idx_pw_rfqs_pipeline
  ON pw_rfqs(workspace_id,status,response_due_at);

CREATE TABLE IF NOT EXISTS pw_rfq_items (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  rfq_id TEXT NOT NULL,
  service_category TEXT NOT NULL,
  scope_description TEXT NOT NULL DEFAULT '',
  quantity REAL,
  quantity_unit TEXT NOT NULL DEFAULT '',
  required_by TEXT NOT NULL DEFAULT '',
  special_requirements TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,rfq_id) REFERENCES pw_rfqs(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_rfq_items_parent
  ON pw_rfq_items(workspace_id,rfq_id);

CREATE TABLE IF NOT EXISTS pw_quotes (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  rfq_id TEXT NOT NULL,
  provider_organization_id TEXT,
  provider_name TEXT NOT NULL DEFAULT '',
  quote_reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','under_review','accepted_by_customer','rejected','expired','withdrawn')),
  currency TEXT NOT NULL DEFAULT 'VND',
  subtotal REAL,
  tax_amount REAL,
  total_amount REAL,
  transit_days_min REAL,
  transit_days_max REAL,
  validity_until TEXT NOT NULL DEFAULT '',
  inclusions TEXT NOT NULL DEFAULT '',
  exclusions TEXT NOT NULL DEFAULT '',
  assumptions TEXT NOT NULL DEFAULT '',
  source_document_ref TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,rfq_id) REFERENCES pw_rfqs(workspace_id,id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id,provider_organization_id) REFERENCES pw_organizations(workspace_id,id)
);
CREATE INDEX IF NOT EXISTS idx_pw_quotes_rfq
  ON pw_quotes(workspace_id,rfq_id,status);

CREATE TABLE IF NOT EXISTS pw_quote_items (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  item_code TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  amount REAL,
  currency TEXT NOT NULL DEFAULT 'VND',
  unit TEXT NOT NULL DEFAULT '',
  quantity REAL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,quote_id) REFERENCES pw_quotes(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_quote_items_parent
  ON pw_quote_items(workspace_id,quote_id);

CREATE TABLE IF NOT EXISTS pw_audit_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_subject TEXT NOT NULL,
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','failed')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_audit_workspace_time
  ON pw_audit_events(workspace_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pw_audit_actor_time
  ON pw_audit_events(workspace_id,actor_subject,created_at DESC);
