-- PORTWAY SI workspace + zone isolation and review lifecycle.
-- Staging-only schema. Legacy knowledge remains unassigned and is never RAG-eligible.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS pw_workspace_zones (
  workspace_id TEXT NOT NULL,
  zone_key TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, zone_key),
  FOREIGN KEY (workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE,
  CHECK (length(zone_key) BETWEEN 1 AND 64)
);

CREATE TABLE IF NOT EXISTS pw_workspace_zone_members (
  workspace_id TEXT NOT NULL,
  zone_key TEXT NOT NULL,
  member_subject TEXT NOT NULL,
  identity_provider TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','analyst','sales','viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, zone_key, identity_provider, member_subject),
  FOREIGN KEY (workspace_id, zone_key) REFERENCES pw_workspace_zones(workspace_id, zone_key) ON DELETE CASCADE
);

INSERT OR IGNORE INTO pw_workspace_zones (workspace_id, zone_key, display_name)
SELECT id, 'default', 'Default zone' FROM pw_workspaces;
INSERT OR IGNORE INTO pw_workspace_zone_members (workspace_id, zone_key, member_subject, identity_provider, role, status)
SELECT workspace_id, 'default', member_subject, identity_provider, role, status
FROM pw_workspace_members WHERE status = 'active';

ALTER TABLE portway_knowledge ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy_unassigned';
ALTER TABLE portway_knowledge ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE portway_knowledge ADD COLUMN rag_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rag_enabled IN (0,1));
ALTER TABLE portway_knowledge ADD COLUMN created_by TEXT NOT NULL DEFAULT '';
ALTER TABLE portway_knowledge ADD COLUMN approved_by TEXT;
ALTER TABLE portway_knowledge ADD COLUMN approved_at TEXT;
ALTER TABLE portway_knowledge ADD COLUMN review_action TEXT NOT NULL DEFAULT 'legacy_unreviewed';
ALTER TABLE portway_knowledge ADD COLUMN reviewed_by TEXT;
ALTER TABLE portway_knowledge ADD COLUMN reviewed_at TEXT;
ALTER TABLE portway_knowledge ADD COLUMN review_reason TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_portway_knowledge_scope_rag
ON portway_knowledge(workspace_id, zone_key, approval_status, rag_enabled, modified_at DESC);

ALTER TABLE pw_organizations ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_lead_opportunities ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_partner_reviews ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_route_studies ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_route_options ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_shipment_batches ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_shipment_metrics ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_trade_cases ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_trade_evidence ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE pw_trade_audit_events ADD COLUMN zone_key TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_pw_org_scope ON pw_organizations(workspace_id, zone_key, legal_name);
CREATE INDEX IF NOT EXISTS idx_pw_leads_scope ON pw_lead_opportunities(workspace_id, zone_key, status, fit_score DESC);
CREATE INDEX IF NOT EXISTS idx_pw_partner_scope ON pw_partner_reviews(workspace_id, zone_key, organization_id);
CREATE INDEX IF NOT EXISTS idx_pw_route_scope ON pw_route_studies(workspace_id, zone_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_pw_route_options_scope ON pw_route_options(workspace_id, zone_key, route_study_id);
CREATE INDEX IF NOT EXISTS idx_pw_batch_scope ON pw_shipment_batches(workspace_id, zone_key, created_at);
CREATE INDEX IF NOT EXISTS idx_pw_metrics_scope ON pw_shipment_metrics(workspace_id, zone_key, batch_id);
CREATE INDEX IF NOT EXISTS idx_pw_trade_cases_scope ON pw_trade_cases(workspace_id, zone_key, status, updated_at);
CREATE INDEX IF NOT EXISTS idx_pw_trade_evidence_scope ON pw_trade_evidence(workspace_id, zone_key, case_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pw_trade_audit_scope ON pw_trade_audit_events(workspace_id, zone_key, object_type, object_id, created_at);

CREATE TABLE IF NOT EXISTS pw_knowledge_review_events (
  id TEXT PRIMARY KEY,
  knowledge_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  zone_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('approved','rejected','revoked')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (knowledge_id) REFERENCES portway_knowledge(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_pw_knowledge_review_scope
ON pw_knowledge_review_events(workspace_id, zone_key, knowledge_id, created_at);

-- Enforce same-zone parent/child relationships even if an application query is defective.
CREATE TRIGGER IF NOT EXISTS trg_pw_lead_same_zone_insert
BEFORE INSERT ON pw_lead_opportunities
WHEN NOT EXISTS (SELECT 1 FROM pw_organizations o WHERE o.workspace_id=NEW.workspace_id AND o.id=NEW.organization_id AND o.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: lead organization'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_partner_same_zone_insert
BEFORE INSERT ON pw_partner_reviews
WHEN NOT EXISTS (SELECT 1 FROM pw_organizations o WHERE o.workspace_id=NEW.workspace_id AND o.id=NEW.organization_id AND o.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: partner organization'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_route_option_same_zone_insert
BEFORE INSERT ON pw_route_options
WHEN NOT EXISTS (SELECT 1 FROM pw_route_studies r WHERE r.workspace_id=NEW.workspace_id AND r.id=NEW.route_study_id AND r.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: route study'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_metrics_same_zone_insert
BEFORE INSERT ON pw_shipment_metrics
WHEN NOT EXISTS (SELECT 1 FROM pw_shipment_batches b WHERE b.workspace_id=NEW.workspace_id AND b.id=NEW.batch_id AND b.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: shipment batch'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_trade_evidence_same_zone_insert
BEFORE INSERT ON pw_trade_evidence
WHEN NOT EXISTS (SELECT 1 FROM pw_trade_cases c WHERE c.workspace_id=NEW.workspace_id AND c.id=NEW.case_id AND c.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: trade case'); END;

-- Every tenant record must reference an active zone. Legacy knowledge is intentionally exempt.
CREATE TRIGGER IF NOT EXISTS trg_pw_org_zone_insert
BEFORE INSERT ON pw_organizations
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: organization'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_org_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_organizations
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: organization'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_lead_zone_insert
BEFORE INSERT ON pw_lead_opportunities
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: lead'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_lead_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_lead_opportunities
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: lead'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_partner_zone_insert
BEFORE INSERT ON pw_partner_reviews
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: partner review'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_partner_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_partner_reviews
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: partner review'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_route_zone_insert
BEFORE INSERT ON pw_route_studies
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: route study'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_route_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_route_studies
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: route study'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_route_option_zone_insert
BEFORE INSERT ON pw_route_options
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: route option'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_route_option_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_route_options
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: route option'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_batch_zone_insert
BEFORE INSERT ON pw_shipment_batches
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: shipment batch'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_batch_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_shipment_batches
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: shipment batch'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_metrics_zone_insert
BEFORE INSERT ON pw_shipment_metrics
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: shipment metrics'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_metrics_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_shipment_metrics
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: shipment metrics'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_trade_case_zone_insert
BEFORE INSERT ON pw_trade_cases
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: trade case'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_trade_case_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_trade_cases
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: trade case'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_trade_evidence_zone_update
BEFORE UPDATE OF workspace_id,zone_key,case_id ON pw_trade_evidence
WHEN NOT EXISTS (SELECT 1 FROM pw_trade_cases c WHERE c.workspace_id=NEW.workspace_id AND c.id=NEW.case_id AND c.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: trade case'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_zone_insert
BEFORE INSERT ON portway_knowledge
WHEN NEW.workspace_id <> 'legacy_unassigned' AND NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: knowledge'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON portway_knowledge
WHEN NEW.workspace_id <> 'legacy_unassigned' AND NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: knowledge'); END;

-- Review events are append-only. Corrections are represented by a new event.
CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_review_events_no_update
BEFORE UPDATE ON pw_knowledge_review_events
BEGIN SELECT RAISE(ABORT, 'knowledge review audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_review_events_no_delete
BEFORE DELETE ON pw_knowledge_review_events
BEGIN SELECT RAISE(ABORT, 'knowledge review audit is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_trade_audit_no_update
BEFORE UPDATE ON pw_trade_audit_events
BEGIN SELECT RAISE(ABORT, 'trade audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_trade_audit_no_delete
BEFORE DELETE ON pw_trade_audit_events
BEGIN SELECT RAISE(ABORT, 'trade audit is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_trade_audit_zone_insert
BEFORE INSERT ON pw_trade_audit_events
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: trade audit'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_trade_audit_zone_update
BEFORE UPDATE OF workspace_id,zone_key ON pw_trade_audit_events
WHEN NOT EXISTS (SELECT 1 FROM pw_workspace_zones z WHERE z.workspace_id=NEW.workspace_id AND z.zone_key=NEW.zone_key AND z.status='active')
BEGIN SELECT RAISE(ABORT, 'unknown workspace zone: trade audit'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_review_event_scope
BEFORE INSERT ON pw_knowledge_review_events
WHEN NOT EXISTS (SELECT 1 FROM portway_knowledge k WHERE k.id=NEW.knowledge_id AND k.workspace_id=NEW.workspace_id AND k.zone_key=NEW.zone_key)
BEGIN SELECT RAISE(ABORT, 'workspace/zone mismatch: knowledge review audit'); END;

CREATE TRIGGER IF NOT EXISTS trg_pw_zone_member_workspace_insert
BEFORE INSERT ON pw_workspace_zone_members
WHEN NEW.status='active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_members wm
  WHERE wm.workspace_id=NEW.workspace_id
    AND wm.identity_provider=NEW.identity_provider
    AND wm.member_subject=NEW.member_subject
    AND wm.status='active'
    AND wm.role=NEW.role
)
BEGIN SELECT RAISE(ABORT, 'active zone membership requires matching active workspace membership'); END;
CREATE TRIGGER IF NOT EXISTS trg_pw_zone_member_workspace_update
BEFORE UPDATE OF workspace_id,identity_provider,member_subject,role,status ON pw_workspace_zone_members
WHEN NEW.status='active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_members wm
  WHERE wm.workspace_id=NEW.workspace_id
    AND wm.identity_provider=NEW.identity_provider
    AND wm.member_subject=NEW.member_subject
    AND wm.status='active'
    AND wm.role=NEW.role
)
BEGIN SELECT RAISE(ABORT, 'active zone membership requires matching active workspace membership'); END;
