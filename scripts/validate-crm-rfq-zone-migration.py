#!/usr/bin/env python3
"""Validate PORTWAY SI migration chain and CRM/RFQ workspace-zone constraints using SQLite."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    "0001_knowledge.sql",
    "0002_commercial_workspace.sql",
    "0003_trade_evidence.sql",
    "0004_workspace_zone_guardrails.sql",
    "0005_knowledge_review_cas.sql",
    "0006_workspace_zone_reviewers.sql",
    "0007_workspace_crm_rfq.sql",
]

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
for name in MIGRATIONS:
    path = ROOT / "migrations" / name
    if not path.is_file():
        raise SystemExit(f"FAIL: missing migration {name}")
    db.executescript(path.read_text(encoding="utf-8"))
    print(f"PASS: applied {name}")

db.execute("INSERT INTO pw_workspaces (id,display_name,owner_subject,identity_provider) VALUES ('ws','Test Workspace','owner','cloudflare_access')")
db.execute("INSERT INTO pw_workspace_members (workspace_id,member_subject,identity_provider,role,status) VALUES ('ws','owner','cloudflare_access','owner','active')")
for zone in ("zone-a", "zone-b"):
    db.execute("INSERT INTO pw_workspace_zones (workspace_id,zone_key,display_name) VALUES ('ws',?,?)", (zone, zone))
    db.execute("INSERT INTO pw_workspace_zone_members (workspace_id,zone_key,member_subject,identity_provider,role,status) VALUES ('ws',?,'owner','cloudflare_access','owner','active')", (zone,))

db.execute("INSERT INTO pw_organizations (id,workspace_id,zone_key,legal_name) VALUES ('org-a','ws','zone-a','Org A')")
db.execute("INSERT INTO pw_organizations (id,workspace_id,zone_key,legal_name) VALUES ('org-b','ws','zone-b','Org B')")
db.execute("INSERT INTO pw_rfqs (id,workspace_id,zone_key,organization_id,reference_code,title,origin,destination,created_by_subject) VALUES ('rfq-a','ws','zone-a','org-a','RFQ-A','Test RFQ','A','B','owner')")
db.execute("INSERT INTO pw_rfq_items (id,workspace_id,zone_key,rfq_id,service_category) VALUES ('item-a','ws','zone-a','rfq-a','sea freight')")
print("PASS: valid workspace-zone CRM/RFQ records inserted")

def must_fail(label, statement, params=()):
    try:
        db.execute(statement, params)
    except sqlite3.IntegrityError:
        print(f"PASS: {label} rejected by database")
        return
    raise SystemExit(f"FAIL: {label} unexpectedly succeeded")

must_fail(
    "cross-zone quote provider",
    "INSERT INTO pw_quotes (id,workspace_id,zone_key,rfq_id,provider_organization_id) VALUES ('quote-x','ws','zone-a','rfq-a','org-b')"
)
must_fail(
    "cross-zone RFQ item",
    "INSERT INTO pw_rfq_items (id,workspace_id,zone_key,rfq_id,service_category) VALUES ('item-x','ws','zone-b','rfq-a','road')"
)
must_fail(
    "cross-zone CRM lead organization",
    "INSERT INTO pw_lead_opportunities (id,workspace_id,zone_key,organization_id,target_service) VALUES ('lead-x','ws','zone-a','org-b','freight')"
)
must_fail(
    "inactive/unknown zone RFQ",
    "INSERT INTO pw_rfqs (id,workspace_id,zone_key,reference_code,title,origin,destination,created_by_subject) VALUES ('rfq-x','ws','zone-missing','RFQ-X','Bad','A','B','owner')"
)

db.execute("INSERT INTO pw_audit_events (id,workspace_id,zone_key,actor_subject,action,object_type,object_id,outcome) VALUES ('audit-a','ws','zone-a','owner','rfq.create','rfq','rfq-a','success')")
must_fail("audit update", "UPDATE pw_audit_events SET action='tampered' WHERE id='audit-a'")
must_fail("audit delete", "DELETE FROM pw_audit_events WHERE id='audit-a'")

violations = db.execute("PRAGMA foreign_key_check").fetchall()
if violations:
    raise SystemExit(f"FAIL: foreign_key_check returned {violations!r}")
print("PASS: foreign_key_check")
print("PASS: PORTWAY CRM/RFQ migration and zone isolation validation")
