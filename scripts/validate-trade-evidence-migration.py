import sqlite3
from pathlib import Path

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.execute("CREATE TABLE pw_workspaces (id TEXT PRIMARY KEY)")
db.executescript(Path("migrations/0003_trade_evidence.sql").read_text(encoding="utf-8"))
db.executemany("INSERT INTO pw_workspaces (id) VALUES (?)", [("workspace-A",), ("workspace-B",)])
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
