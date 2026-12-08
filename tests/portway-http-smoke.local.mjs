import assert from "node:assert/strict";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:8787";
const admin = process.env.SMOKE_ADMIN_TOKEN;
const otherAdmin = process.env.SMOKE_OTHER_ADMIN_TOKEN;
const legacyReviewer = process.env.SMOKE_REVIEWER_TOKEN;
if (!admin || !otherAdmin || !legacyReviewer) throw new Error("Ephemeral local-only smoke tokens are required in process environment.");

const results = [];
async function request(label, path, token, payload, accessJwt = null) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "origin": "https://portwaysix5564.pinet.com",
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(accessJwt ? { "Cf-Access-Jwt-Assertion": accessJwt } : {})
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

try {
  // T1: create and update within the same Workspace/Zone.
  const t1a = await request("T1 create STG-001", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_A", "Zone_1", "STG-001 original body"));
  const t1b = await request("T1 update STG-001", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_A", "Zone_1", "STG-001 updated body"));
  check("T1 create/update accepted", t1a.status === 200 && t1b.status === 200, "Both same-scope upserts must return HTTP 200.");

  // T2: invalid admin credential and cross-scope ownership conflict.
  const t2a = await request("T2 alternate admin token", "/api/admin/knowledge/upsert", otherAdmin,
    record("STG-001", "WS_A", "Zone_1", "MUST NOT overwrite"));
  const t2b = await request("T2 cross-workspace overwrite", "/api/admin/knowledge/upsert", admin,
    record("STG-001", "WS_B", "Zone_1", "MUST NOT overwrite"));
  check("T2 foreign admin token denied", t2a.status === 401, JSON.stringify(t2a.body));
  check("T2 cross-workspace overwrite denied", t2b.status === 409, JSON.stringify(t2b.body));

  // T3: legacy static reviewer bearer token must no longer authorize review.
  const t3a = await request("T3 stale CAS with legacy reviewer bearer", "/api/admin/knowledge/review", legacyReviewer,
    review("STG-001", "WS_A", "Zone_1", 1, "legacy-review-v1"));
  const t3b = await request("T3 valid CAS with legacy reviewer bearer", "/api/admin/knowledge/review", legacyReviewer,
    review("STG-001", "WS_A", "Zone_1", 2, "legacy-review-v2"));
  check("T3 static global reviewer token rejected", t3a.status === 401 && t3b.status === 401,
    "Review now requires a verified Cloudflare Access JWT plus a scoped reviewer grant.");

  // T4: RAG is default-deny without a verified Cloudflare Access JWT.
  const t4 = await request("T4 RAG without Access JWT", "/api/knowledge/search", null,
    { query: "STG-001", workspace_id: "WS_A", zone_key: "Zone_1" });
  check("T4 RAG rejects missing Access JWT", t4.status === 401, JSON.stringify(t4.body));

  // T5: an arbitrary bearer token cannot cross Workspace or Zone boundaries.
  const t5a = await request("T5 missing reviewer identity", "/api/admin/knowledge/review", null,
    review("STG-001", "WS_A", "Zone_1", 2, "missing-reviewer"));
  const t5b = await request("T5 legacy reviewer attempts WS_B", "/api/admin/knowledge/review", legacyReviewer,
    review("STG-002", "WS_B", "Zone_1", 1, "legacy-cross-workspace"));
  const t5c = await request("T5 legacy reviewer attempts Zone_2", "/api/admin/knowledge/review", legacyReviewer,
    review("STG-001", "WS_A", "Zone_2", 2, "legacy-cross-zone"));
  check("T5 missing reviewer identity denied", t5a.status === 401, JSON.stringify(t5a.body));
  check("T5 global token cannot authorize cross-workspace review", t5b.status === 401, JSON.stringify(t5b.body));
  check("T5 global token cannot authorize cross-zone review", t5c.status === 401, JSON.stringify(t5c.body));
} catch (error) {
  process.stderr.write("SMOKE HARNESS ERROR: " + (error?.stack || error) + "\n");
  process.exitCode = 1;
}

const assertions = results.filter(x => x.assertion);
const failed = assertions.filter(x => x.result === "FAIL");
process.stdout.write("\n=== HTTP SMOKE SUMMARY ===\n");
process.stdout.write(JSON.stringify({ totalAssertions: assertions.length, passedAssertions: assertions.length - failed.length, failedAssertions: failed }, null, 2) + "\n");
if (failed.length) process.exitCode = 1;
