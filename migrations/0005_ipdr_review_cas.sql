-- PORTWAY IPDR review CAS and transition identity.
-- Source-only migration. Do not apply to any database without separate owner approval.
ALTER TABLE portway_knowledge ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);
ALTER TABLE portway_knowledge ADD COLUMN last_transition_id TEXT;

ALTER TABLE pw_knowledge_review_events ADD COLUMN transition_id TEXT;
ALTER TABLE pw_knowledge_review_events ADD COLUMN record_version INTEGER;
ALTER TABLE pw_knowledge_review_events ADD COLUMN rag_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rag_enabled IN (0,1));

CREATE UNIQUE INDEX IF NOT EXISTS uq_pw_knowledge_review_transition_id
ON pw_knowledge_review_events(transition_id)
WHERE transition_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pw_knowledge_version
ON portway_knowledge(workspace_id, zone_key, id, version);
