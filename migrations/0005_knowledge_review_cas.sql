-- PORTWAY knowledge review CAS/idempotency/audit extension v1.
-- Source-only migration. Do not apply to any D1 database without separate owner approval.
ALTER TABLE portway_knowledge
  ADD COLUMN review_version INTEGER NOT NULL DEFAULT 1 CHECK (review_version >= 1);
ALTER TABLE portway_knowledge
  ADD COLUMN last_review_transition_id TEXT;

CREATE TRIGGER IF NOT EXISTS trg_portway_knowledge_ownership_immutable
BEFORE UPDATE ON portway_knowledge
WHEN NEW.workspace_id IS NOT OLD.workspace_id
  OR NEW.zone_key IS NOT OLD.zone_key
  OR NEW.created_by IS NOT OLD.created_by
BEGIN
  SELECT RAISE(ABORT, 'OWNERSHIP_VIOLATION');
END;

ALTER TABLE pw_knowledge_review_events ADD COLUMN from_status TEXT;
ALTER TABLE pw_knowledge_review_events ADD COLUMN to_status TEXT;
ALTER TABLE pw_knowledge_review_events ADD COLUMN record_version INTEGER;
ALTER TABLE pw_knowledge_review_events ADD COLUMN transition_id TEXT;
ALTER TABLE pw_knowledge_review_events ADD COLUMN rag_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rag_enabled IN (0,1));

CREATE UNIQUE INDEX IF NOT EXISTS idx_pw_knowledge_review_transition
ON pw_knowledge_review_events(transition_id)
WHERE transition_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pw_knowledge_review_batch_guard (
  guard_id TEXT PRIMARY KEY
);
CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_review_guard_requires_event
BEFORE INSERT ON pw_knowledge_review_batch_guard
WHEN NOT EXISTS (SELECT 1 FROM pw_knowledge_review_events WHERE transition_id = NEW.guard_id)
BEGIN
  SELECT RAISE(ABORT, 'knowledge review audit event missing');
END;
CREATE TRIGGER IF NOT EXISTS trg_pw_knowledge_review_guard_cleanup
AFTER INSERT ON pw_knowledge_review_batch_guard
BEGIN
  DELETE FROM pw_knowledge_review_batch_guard WHERE guard_id = NEW.guard_id;
END;
