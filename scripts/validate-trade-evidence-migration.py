import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(Path("migrations/0002_commercial_workspace.sql").read_text(encoding="utf-8"))
db.executescript(Path("migrations/0003_trade_evidence.sql").read_text(encoding="utf-8"))
db.executemany(
    "INSERT INTO pw_workspaces (id, display_name, owner_subject, identity_provider) VALUES (?, ?, ?, ?)",
    [("workspace-A", "Workspace A", "owner-A", "cloudflare_access"), ("workspace-B", "Workspace B", "owner-B", "cloudflare_access")],
)
db.executemany(
    "INSERT INTO pw_workspace_members (workspace_id, member_subject, identity_provider, role, status) VALUES (?, ?, ?, ?, 'active')",
    [("workspace-A", "owner-A", "cloudflare_access", "owner"), ("workspace-B", "owner-B", "cloudflare_access", "owner")],
)
db.execute(
    "INSERT INTO pw_trade_cases (id, workspace_id, case_type, case_reference, created_by) VALUES (?, ?, ?, ?, ?)",
    ("case-A", "workspace-A", "shipment", "CM-001", "owner-A"),
)
db.execute(
    "INSERT INTO pw_trade_cases (id, workspace_id, case_type, case_reference, created_by) VALUES (?, ?, ?, ?, ?)",
    ("case-B", "workspace-B", "warehouse", "WH-001", "owner-B"),
)
db.execute(
    "INSERT INTO pw_trade_evidence (id, workspace_id, case_id, evidence_type, verification_status, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    ("evidence-A", "workspace-A", "case-A", "Commercial invoice", "source_declared", "owner-A"),
)
try:
    db.execute(
        "INSERT INTO pw_trade_evidence (id, workspace_id, case_id, evidence_type, created_by) VALUES (?, ?, ?, ?, ?)",
        ("cross-tenant", "workspace-B", "case-A", "Invoice", "owner-B"),
    )
    raise AssertionError("Cross-tenant foreign key was accepted")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        "INSERT INTO pw_trade_cases (id, workspace_id, case_type, case_reference, created_by) VALUES (?, ?, ?, ?, ?)",
        ("duplicate", "workspace-A", "shipment", "CM-001", "owner-A"),
    )
    raise AssertionError("Duplicate case reference was accepted")
except sqlite3.IntegrityError:
    pass
db.execute(
    "INSERT INTO pw_trade_evidence (id, workspace_id, case_id, evidence_type, verification_status, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    ("missing-A", "workspace-A", "case-A", "Packing list", "missing", "owner-A"),
)
assert db.execute("PRAGMA foreign_key_check").fetchall() == []
assert db.execute("SELECT COUNT(*) FROM pw_trade_evidence WHERE workspace_id='workspace-A'").fetchone()[0] == 2
print("trade evidence migration schema, tenant foreign keys and constraints: PASS")
