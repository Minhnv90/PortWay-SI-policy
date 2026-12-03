-- PORTWAY SI trade evidence workflow. Apply only to isolated staging D1 after review.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS pw_trade_cases (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  case_type TEXT NOT NULL CHECK (case_type IN ('shipment','warehouse','receivable')),
  case_reference TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','evidence_pending','under_review','ready_to_share','closed','disputed')),
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,case_reference),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_trade_cases_status ON pw_trade_cases(workspace_id,status,updated_at);

CREATE TABLE IF NOT EXISTS pw_trade_evidence (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  source_reference TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  issue_date TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  file_sha256 TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'source_declared'
    CHECK (verification_status IN ('not_checked','source_declared','counterparty_confirmed','independent_check_recorded','missing','rejected','expired')),
  verification_method TEXT NOT NULL DEFAULT '',
  verifier_label TEXT NOT NULL DEFAULT '',
  verification_note TEXT NOT NULL DEFAULT '',
  verified_at TEXT NOT NULL DEFAULT '',
  sensitivity TEXT NOT NULL DEFAULT 'confidential'
    CHECK (sensitivity IN ('internal','confidential','restricted')),
  expiry_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,case_id) REFERENCES pw_trade_cases(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_trade_evidence_case ON pw_trade_evidence(workspace_id,case_id,created_at);

CREATE TABLE IF NOT EXISTS pw_trade_audit_events (
  id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  actor_subject TEXT NOT NULL,
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id) REFERENCES pw_workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pw_trade_audit_case ON pw_trade_audit_events(workspace_id,object_type,object_id,created_at);
