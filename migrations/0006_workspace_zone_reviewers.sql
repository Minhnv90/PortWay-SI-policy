-- PORTWAY reviewer authorization scoped to active Workspace membership and exact Zone.
-- Source-only until owner separately approves remote D1 staging migration.

CREATE TABLE IF NOT EXISTS pw_workspace_zone_reviewers (
  workspace_id TEXT NOT NULL,
  zone_key TEXT NOT NULL,
  identity_provider TEXT NOT NULL,
  member_subject TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'reviewer' CHECK (role = 'reviewer'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, zone_key, identity_provider, member_subject),
  FOREIGN KEY (workspace_id, zone_key)
    REFERENCES pw_workspace_zones(workspace_id, zone_key) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, identity_provider, member_subject)
    REFERENCES pw_workspace_members(workspace_id, identity_provider, member_subject) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pw_zone_reviewers_active
  ON pw_workspace_zone_reviewers(workspace_id, zone_key, identity_provider, member_subject, status);

CREATE TRIGGER IF NOT EXISTS trg_pw_zone_reviewer_requires_active_workspace_member_insert
BEFORE INSERT ON pw_workspace_zone_reviewers
WHEN NEW.status = 'active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_members wm
  WHERE wm.workspace_id = NEW.workspace_id
    AND wm.identity_provider = NEW.identity_provider
    AND wm.member_subject = NEW.member_subject
    AND wm.status = 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'active reviewer requires active workspace membership');
END;

CREATE TRIGGER IF NOT EXISTS trg_pw_zone_reviewer_requires_active_workspace_member_update
BEFORE UPDATE OF workspace_id, zone_key, identity_provider, member_subject, role, status
ON pw_workspace_zone_reviewers
WHEN NEW.status = 'active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_members wm
  WHERE wm.workspace_id = NEW.workspace_id
    AND wm.identity_provider = NEW.identity_provider
    AND wm.member_subject = NEW.member_subject
    AND wm.status = 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'active reviewer requires active workspace membership');
END;

CREATE TRIGGER IF NOT EXISTS trg_pw_zone_reviewer_requires_active_zone_insert
BEFORE INSERT ON pw_workspace_zone_reviewers
WHEN NEW.status = 'active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_zones z
  WHERE z.workspace_id = NEW.workspace_id
    AND z.zone_key = NEW.zone_key
    AND z.status = 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'active reviewer requires active zone');
END;

CREATE TRIGGER IF NOT EXISTS trg_pw_zone_reviewer_requires_active_zone_update
BEFORE UPDATE OF workspace_id, zone_key, status ON pw_workspace_zone_reviewers
WHEN NEW.status = 'active' AND NOT EXISTS (
  SELECT 1 FROM pw_workspace_zones z
  WHERE z.workspace_id = NEW.workspace_id
    AND z.zone_key = NEW.zone_key
    AND z.status = 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'active reviewer requires active zone');
END;

ALTER TABLE pw_knowledge_review_events ADD COLUMN reviewer_id TEXT;
ALTER TABLE pw_knowledge_review_events ADD COLUMN review_version INTEGER;
