import assert from "node:assert/strict";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:8787";
const admin = process.env.SMOKE_ADMIN_TOKEN;
const otherAdmin = process.env.SMOKE_OTHER_ADMIN_TOKEN;
const reviewer = process.env.SMOKE_REVIEWER_TOKEN;
if (!admin || !otherAdmin || !reviewer) throw new Error("Ephemeral test tokens are required in process environment.");

const results = [];
async function request(label, path, token, payload) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "origin": "https://portwaysix5564.pinet.com",
      ...(token ? { authorization: "Bearer " + token } : {})
    },
    body: JSON.stringify(payload)
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  const entry = { label, status: response.status, body };
  results.push(entry);
  process.stdout.write(JSON.stringify(entry) + "\n");
  return entry;
}
function check(label, condition, detail = "") {
  const entry = { assertion: label, result: condition ? "PASS" : "FAIL", detail };
  results.push(entry);
  process.stdout.write(JSON.stringify(entry) + "\n");
  return condition;
}
const record = (id, workspace_id, zone_key, body) => ({
  record: {
    id, workspace_id, zone_key,
    title: "Local HTTP smoke " + id,
    body,
    source_url: "https://example.invalid/" + id,
    source_title: "Synthetic local test fixture",
    source_organization: "Internal test only",
    evidence_status: "verified"
  }
});
const review = (id, workspace_id, zone_key, expected_version, transition_id) => ({
  id, workspace_id, zone_key, action: "approve",
  reason: "Synthetic local smoke test only",
  rag_enabled: true, expected_version, transition_id
});

let failed = false;
try {
  // Test 1: create, update, and verify the review version through CAS.
  const t1a = await request("T1 create STG-001", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_A", "Zone_1", "STG-001 original body"));
  const t1b = await request("T1 update STG-001", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_A", "Zone_1", "STG-001 updated body"));
  check("T1 upsert create/update HTTP 200", t1a.status === 200 && t1b.status === 200,
    "Expected both upserts to return 200.");

  // Test 2: another admin token is not configured; a foreign token must fail.
  const t2a = await request("T2 alternate admin token", "/api/admin/knowledge/upsert", otherAdmin,
    record("STG-001", "WS_B", "Zone_1", "MUST NOT overwrite"));
  const t2b = await request("T2 cross-workspace overwrite", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_B", "Zone_1", "MUST NOT overwrite"));
  check("T2 foreign token denied", t2a.status === 401, "The current implementation uses one global admin token.");
  check("T2 cross-scope overwrite rejected", t2b.status === 409,
    "Expected ownership/scope conflict for an existing ID.");

  // Test 3: stale CAS, approval, and exact replay.
  const t3a = await request("T3 stale expected_version=1", "/api/admin/knowledge/review", reviewer,
    review("STG-001", "WS_A", "Zone_1", 1, "smoke-stg001-v1"));
  const t3b = await request("T3 approve expected_version=2", "/api/admin/knowledge/review", reviewer,
    review("STG-001", "WS_A", "Zone_1", 2, "smoke-stg001-v2"));
  const t3c = await request("T3 replay identical transition_id", "/api/admin/knowledge/review", reviewer,
    review("STG-001", "WS_A", "Zone_1", 2, "smoke-stg001-v2"));
  check("T3 stale CAS returns 409", t3a.status === 409, JSON.stringify(t3a.body));
  check("T3 valid approval returns 200 and RAG enabled", t3b.status === 200 && t3b.body?.rag_enabled === true,
    JSON.stringify(t3b.body));
  check("T3 replay creates no second transition", t3c.status === 200 && t3c.body?.idempotent_replay === true,
    "Current behavior is idempotent HTTP 200, not HTTP 409 replay rejection. Audit count is checked by D1 SQL after this run.");

  // Test 4: the public HTTP RAG endpoint requires a real Cloudflare Access JWT.
  const t4a = await request("T4 RAG STG-001 without Access JWT", "/api/knowledge/search", null,
    { query: "STG-001", workspace_id: "WS_A", zone_key: "Zone_1" });
  const t4b = await request("T4 RAG STG-002 without Access JWT", "/api/knowledge/search", null,
    { query: "STG-002", workspace_id: "WS_B", zone_key: "Zone_1" });
  check("T4 RAG endpoint fails closed without Access JWT/configuration", t4a.status === 503 && t4b.status === 503,
    "Expected fail-closed 503 because no real ACCESS_ISSUER/ACCESS_AUD or signed Cloudflare Access JWT is configured. Positive retrieval remains BLOCKED.");

  // Test 5: missing token and wrong record scope; then probe whether a reviewer
  // who is only a member of WS_A can approve a record in WS_B.
  const t5a = await request("T5 missing reviewer token", "/api/admin/knowledge/review", null,
    review("STG-001", "WS_A", "Zone_1", 2, "smoke-missing-reviewer"));
  const t5b = await request("T5 wrong record scope", "/api/admin/knowledge/review", reviewer,
    review("STG-001", "WS_B", "Zone_1", 2, "smoke-wrong-scope"));
  const t5c = await request("T5 create STG-002 in WS_B", "/api/admin/knowledge/upsert", admin,
    record("STG-002", "WS_B", "Zone_1", "STG-002 pending review"));
  const t5d = await request("T5 reviewer from WS_A attempts WS_B approval", "/api/admin/knowledge/review", reviewer,
    review("STG-002", "WS_B", "Zone_1", 1, "smoke-cross-tenant-reviewer"));
  check("T5 missing reviewer token denied", t5a.status === 401, JSON.stringify(t5a.body));
  check("T5 wrong record scope denied", t5b.status === 404, JSON.stringify(t5b.body));
  check("T5 WS_B fixture created", t5c.status === 200, JSON.stringify(t5c.body));
  check("T5 Default-Deny reviewer tenant isolation", t5d.status === 403 || t5d.status === 404,
    "A reviewer with membership only in WS_A must not approve WS_B. Actual response: HTTP " + t5d.status + " " + JSON.stringify(t5d.body));
} catch (error) {
  failed = true;
  process.stderr.write("SMOKE HARNESS ERROR: " + (error?.stack || error) + "\n");
}

const failedChecks = results.filter(x => x.result === "FAIL");
process.stdout.write("\n=== HTTP SMOKE SUMMARY ===\n");
process.stdout.write(JSON.stringify({ totalAssertions: results.filter(x => x.assertion).length, failedAssertions: failedChecks.length, failedChecks }, null, 2) + "\n");
if (failed || failedChecks.length) process.exitCode = 1;
