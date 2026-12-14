import test from "node:test";
import assert from "node:assert/strict";
import { caseInput, evidenceInput, handleTradeEvidence } from "../modules/trade-evidence.mjs";

const principal = { provider: "cloudflare_access", subject: "user-A" };
const headers = { "Access-Control-Allow-Origin": "https://portwaysix5564.pinet.com" };
function fakeDb() {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async all() { calls.push({ kind: "all", sql, values: this.values }); return { results: [{ id: "case-1", case_type: "shipment" }] }; },
        async first() { calls.push({ kind: "first", sql, values: this.values }); return { id: "case-1" }; },
        async run() { calls.push({ kind: "run", sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) { calls.push({ kind: "batch", statements: statements.map(s => ({ sql: s.sql, values: s.values })) }); return statements.map(() => ({ success: true })); }
  };
  return db;
}
const authOk = async () => ({ kind: "verified", principal });
const membership = async (_env, _principal, workspaceId, zoneKey) => workspaceId === "workspace-A" && zoneKey === "zone-a"
  ? { workspace_id: "workspace-A", zone_key: "zone-a", name: "Workspace A", role: "owner" }
  : null;
const request = (path, method = "GET", body = null) => new Request("https://worker.example" + path, {
  method,
  headers: body === null ? {} : { "Content-Type": "application/json" },
  body: body === null ? undefined : JSON.stringify(body)
});

test("case validation rejects unknown types and unsafe references", () => {
  assert.ok(caseInput({ case_type: "loan", case_reference: "X-1" }).error);
  assert.ok(caseInput({ case_type: "shipment", case_reference: "X'); DROP TABLE pw_trade_cases;--" }).error);
  assert.equal(caseInput({ case_type: "shipment", case_reference: "CM-001" }).value.caseType, "shipment");
});

test("evidence validation requires HTTPS and valid SHA-256", () => {
  assert.ok(evidenceInput({ evidence_type: "invoice", source_url: "http://example.com" }, "sales").error);
  assert.ok(evidenceInput({ evidence_type: "invoice", file_sha256: "abc" }, "sales").error);
  const valid = evidenceInput({ evidence_type: "invoice", source_url: "https://example.com/doc", file_sha256: "a".repeat(64) }, "sales");
  assert.equal(valid.value.verificationStatus, "source_declared");
});

test("independent check status cannot be self-assigned by sales role", () => {
  const payload = { evidence_type: "inspection", verification_status: "independent_check_recorded", verification_method: "site inspection", verifier_label: "Inspector", verified_at: "2026-12-03", verification_note: "Report ref 123" };
  assert.ok(evidenceInput(payload, "sales").error);
  assert.equal(evidenceInput(payload, "analyst").value.verificationStatus, "independent_check_recorded");
});

test("rejects missing Access identity", async () => {
  const response = await handleTradeEvidence(request("/api/trade/cases?workspace_id=workspace-A&zone_key=zone-a"), { KNOWLEDGE_DB: fakeDb() }, headers, {
    verifyAccess: async () => ({ kind: "missing" })
  });
  assert.equal(response.status, 401);
});

test("tenant B workspace is denied before any data query", async () => {
  const db = fakeDb();
  const response = await handleTradeEvidence(request("/api/trade/cases?workspace_id=workspace-B&zone_key=zone-a"), { KNOWLEDGE_DB: db }, headers, {
    verifyAccess: authOk, resolveZone: membership
  });
  assert.equal(response.status, 404);
  assert.equal(db.calls.length, 0);
});

test("case list query is scoped by the verified workspace id", async () => {
  const db = fakeDb();
  const response = await handleTradeEvidence(request("/api/trade/cases?workspace_id=workspace-A&zone_key=zone-a"), { KNOWLEDGE_DB: db }, headers, {
    verifyAccess: authOk, resolveZone: membership
  });
  assert.equal(response.status, 200);
  assert.match(db.calls[0].sql, /WHERE workspace_id = \?/);
  assert.deepEqual(db.calls[0].values, ["workspace-A", "zone-a"]);
});

test("viewer cannot create a trade case", async () => {
  const db = fakeDb();
  const response = await handleTradeEvidence(request("/api/trade/cases", "POST", {
    workspace_id: "workspace-A", zone_key: "zone-a", case_type: "shipment", case_reference: "CM-002"
  }), { KNOWLEDGE_DB: db }, headers, {
    verifyAccess: authOk,
    resolveZone: async () => ({ workspace_id: "workspace-A", zone_key: "zone-a", role: "viewer" })
  });
  assert.equal(response.status, 403);
  assert.equal(db.calls.length, 0);
});

test("case creation atomically writes case and audit event under one tenant", async () => {
  const db = fakeDb();
  const response = await handleTradeEvidence(request("/api/trade/cases", "POST", {
    workspace_id: "workspace-A", zone_key: "zone-a", case_type: "shipment", case_reference: "CM-003", location: "Cai Mep"
  }), { KNOWLEDGE_DB: db }, headers, { verifyAccess: authOk, resolveZone: membership });
  assert.equal(response.status, 201);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].kind, "batch");
  assert.equal(db.calls[0].statements.length, 2);
  assert.ok(db.calls[0].statements.every(statement => statement.values.includes("workspace-A") && statement.values.includes("zone-a")));
});

test("same workspace but unauthorized zone is denied before any data query", async () => {
  const db = fakeDb();
  const response = await handleTradeEvidence(request("/api/trade/cases?workspace_id=workspace-A&zone_key=zone-b"), { KNOWLEDGE_DB: db }, headers, {
    verifyAccess: authOk, resolveZone: membership
  });
  assert.equal(response.status, 404);
  assert.equal(db.calls.length, 0);
});

test("trade evidence cancels oversized streamed bodies at the configured byte limit", async () => {
  const db = fakeDb();
  let cancelled = false;
  let emitted = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (emitted === 0) { controller.enqueue(new Uint8Array(8192)); emitted += 1; }
      else if (emitted === 1) { controller.enqueue(new Uint8Array(1)); emitted += 1; }
      // Keep the stream open so reader.cancel() is observable.
    },
    cancel() { cancelled = true; }
  });
  const req = {
    url: "https://worker.example/api/trade/cases",
    method: "POST",
    headers: new Headers({ "Content-Type": "application/json" }),
    body: stream
  };
  const response = await handleTradeEvidence(req, { KNOWLEDGE_DB: db }, headers, {
    verifyAccess: authOk, resolveZone: membership
  });
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.equal(db.calls.length, 0);
});
