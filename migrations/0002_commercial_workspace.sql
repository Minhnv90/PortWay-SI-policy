-- PORTWAY SI commercial workspace schema.
-- Staging migration only. Do not apply until tenant authentication and isolation tests are merged.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS pw_workspaces (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  owner_subject TEXT NOT NULL,
  identity_provider TEXT NOT NULL DEFAULT 'external',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(identity_provider, owner_subject)
);

CREATE TABLE IF NOT EXISTS pw_workspace_members (
  workspace_id TEXT NOT NULL,
  member_subject TEXT NOT NULL,
  identity_provider TEXT NOT NULL DEFAULT 'external',
  role TEXT NOT NULL CHECK (role IN ('owner','admin','analyst','sales','viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id, identity_provider, member_subject),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);

-- Organization-level business records only. Avoid private personal contact enrichment.
CREATE TABLE IF NOT EXISTS pw_organizations (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  trading_name TEXT NOT NULL DEFAULT '',
  enterprise_id TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  public_business_email TEXT NOT NULL DEFAULT '',
  public_switchboard TEXT NOT NULL DEFAULT '',
  registered_address TEXT NOT NULL DEFAULT '',
  operating_areas TEXT NOT NULL DEFAULT '',
  service_categories TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  source_checked_at TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','identity_checked','capability_checked','requires_direct_confirmation')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_org_workspace_name ON pw_organizations(workspace_id, legal_name);
CREATE INDEX IF NOT EXISTS idx_pw_org_enterprise ON pw_organizations(workspace_id, enterprise_id);

CREATE TABLE IF NOT EXISTS pw_lead_opportunities (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  target_service TEXT NOT NULL DEFAULT '',
  target_lane TEXT NOT NULL DEFAULT '',
  fit_score INTEGER NOT NULL DEFAULT 0 CHECK (fit_score BETWEEN 0 AND 100),
  fit_rationale TEXT NOT NULL DEFAULT '',
  buying_signal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'discovered'
    CHECK (status IN ('discovered','identity_checked','fit_review','contact_ready','contacted_by_owner','qualified','not_fit','opted_out')),
  next_action TEXT NOT NULL DEFAULT '',
  owner_member_subject TEXT NOT NULL DEFAULT '',
  last_contacted_at TEXT NOT NULL DEFAULT '',
  opt_out_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,organization_id) REFERENCES pw_organizations(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_leads_pipeline ON pw_lead_opportunities(workspace_id,status,fit_score DESC);

CREATE TABLE IF NOT EXISTS pw_partner_reviews (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  service_scope TEXT NOT NULL DEFAULT '',
  geography TEXT NOT NULL DEFAULT '',
  capability_evidence TEXT NOT NULL DEFAULT '',
  license_evidence TEXT NOT NULL DEFAULT '',
  insurance_evidence TEXT NOT NULL DEFAULT '',
  references_evidence TEXT NOT NULL DEFAULT '',
  open_questions TEXT NOT NULL DEFAULT '',
  review_outcome TEXT NOT NULL DEFAULT 'requires_direct_confirmation'
    CHECK (review_outcome IN ('confirmed','reported','not_found','requires_direct_confirmation')),
  source_bundle TEXT NOT NULL DEFAULT '',
  reviewer_subject TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,organization_id) REFERENCES pw_organizations(workspace_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pw_route_studies (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  cargo_description TEXT NOT NULL DEFAULT '',
  hs_code TEXT NOT NULL DEFAULT '',
  cargo_type TEXT NOT NULL DEFAULT '',
  equipment TEXT NOT NULL DEFAULT '',
  gross_weight_kg REAL,
  shipment_window_start TEXT NOT NULL DEFAULT '',
  shipment_window_end TEXT NOT NULL DEFAULT '',
  incoterm TEXT NOT NULL DEFAULT '',
  special_handling TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','researching','provider_confirmation','ready_for_review','delivered','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pw_route_options (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  route_study_id TEXT NOT NULL,
  sequence_no INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('road','inland_waterway','sea','rail','air','multimodal')),
  origin_node TEXT NOT NULL,
  destination_node TEXT NOT NULL,
  transfer_node TEXT NOT NULL DEFAULT '',
  provider_name TEXT NOT NULL DEFAULT '',
  transit_days_min REAL,
  transit_days_max REAL,
  transit_basis TEXT NOT NULL DEFAULT 'unknown'
    CHECK (transit_basis IN ('quoted','estimated','unknown')),
  cost_amount REAL,
  cost_currency TEXT NOT NULL DEFAULT 'VND',
  cost_basis TEXT NOT NULL DEFAULT 'unknown'
    CHECK (cost_basis IN ('quoted','estimated','unknown')),
  inclusions TEXT NOT NULL DEFAULT '',
  exclusions TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  quote_valid_until TEXT NOT NULL DEFAULT '',
  assumptions TEXT NOT NULL DEFAULT '',
  constraints TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,route_study_id,sequence_no),
  FOREIGN KEY(workspace_id,route_study_id) REFERENCES pw_route_studies(workspace_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pw_shipment_batches (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  label TEXT NOT NULL,
  period_start TEXT NOT NULL DEFAULT '',
  period_end TEXT NOT NULL DEFAULT '',
  source_filename TEXT NOT NULL DEFAULT '',
  data_classification TEXT NOT NULL DEFAULT 'customer_confidential'
    CHECK (data_classification IN ('customer_confidential','restricted')),
  retention_until TEXT NOT NULL DEFAULT '',
  consent_record TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pw_shipment_metrics (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  shipment_reference TEXT NOT NULL DEFAULT '',
  lane TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT '',
  equipment TEXT NOT NULL DEFAULT '',
  quantity REAL,
  quantity_unit TEXT NOT NULL DEFAULT '',
  logistics_cost REAL,
  cost_currency TEXT NOT NULL DEFAULT 'VND',
  transit_hours REAL,
  dwell_hours REAL,
  on_time INTEGER CHECK (on_time IN (0,1)),
  empty_km REAL,
  damage_claim_cost REAL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,batch_id) REFERENCES pw_shipment_batches(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_metrics_batch ON pw_shipment_metrics(workspace_id,batch_id);
