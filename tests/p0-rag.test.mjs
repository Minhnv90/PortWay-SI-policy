import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../worker.js";

const ACCESS_ISSUER = "https://portway-rag-test.cloudflareaccess.com";
const ACCESS_AUD = "portway-rag-audience";
const pair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
Object.assign(jwk, { kid: "portway-rag-key", alg: "RS256", use: "sig" });
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const h = b64({ alg: "RS256", typ: "JWT", kid: "portway-rag-key" });
const p = b64({ iss: ACCESS_ISSUER, aud: ACCESS_AUD, sub: "rag-test-owner", exp: 4102444800, nbf: 0 });
const input = h + "." + p;
const sig = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(input));
const token = input + "." + Buffer.from(sig).toString("base64url");
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => String(url) === ACCESS_ISSUER + "/cdn-cgi/access/certs"
  ? Response.json({ keys: [jwk] }) : originalFetch(url, options);

const workspaceDb = db => ({
  prepare(sql) {
    if (sql.includes("pw_workspace_members")) return { bind(workspaceId) { return { first: async () => workspaceId === "workspace-test" ? ({ workspace_id: "workspace-test", display_name: "Test Workspace", role: "owner" }) : null }; } };
    return db?.prepare ? db.prepare(sql) : { bind() { return { all: async () => ({ results: [] }), first: async () => null }; } };
  }
});
const request = (body) => {
  let finalBody = body;
  if (typeof body === "string") {
    try { const value = JSON.parse(body); if (value && typeof value === "object" && !Array.isArray(value)) finalBody = JSON.stringify({ ...value, workspace_id: value.workspace_id || "workspace-test" }); } catch {}
  }
  return new Request("https://worker.example/api/knowledge/search", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "https://example.com", "Cf-Access-Jwt-Assertion": token }, body: finalBody
  });
};

test("PortWay knowledge RAG rejects missing, malformed and non-object query bodies", async () => {
  const env = { ALLOWED_ORIGINS: "https://example.com", ACCESS_ISSUER, ACCESS_AUD, KNOWLEDGE_DB: workspaceDb({}) };
  for (const body of ["", "{", "null", "[]", "{}", JSON.stringify({ query: " " })]) {
    const response = await worker.fetch(request(body), env, {});
    assert.equal(response.status, body === "" || body === "{" ? 400 : 400);
  }
});

test("RAG search filters approved HTTPS records and matches Vietnamese/acronym terms", async () => {
  const rows = [
    { id: "P101", title: "Hiệp định Thuận lợi hóa Thương mại", source_organization: "World Trade Organization", source_url: "https://www.wto.org/english/tratop_e/tradfa_e/tradfa_e.htm", approval_status: "approved", body: "TFA simplifies customs procedures." },
    { id: "draft", title: "WTO draft", source_url: "https://example.org/draft", approval_status: "draft", body: "Draft evidence" },
    { id: "unsafe", title: "WTO unsafe", source_url: "http://example.org/source", approval_status: "approved", body: "Unsafe source" },
    { id: "blank", title: "WTO blank", source_url: "https://example.org/blank", approval_status: "approved", body: "  " }
  ];
  let sql;
  const db = { prepare: statement => { sql = statement; return { all: async () => ({ results: rows.filter(row => row.approval_status === "approved" && /^https:\/\//i.test(row.source_url) && String(row.body || "").trim()) }) }; } };
  const search = async query => {
    const response = await worker.fetch(request(JSON.stringify({ query })), { ALLOWED_ORIGINS: "https://example.com", ACCESS_ISSUER, ACCESS_AUD, KNOWLEDGE_DB: workspaceDb(db) }, {});
    assert.equal(response.status, 200);
    return response.json();
  };
  for (const query of ["P101", "WTO", "thuan loi thuong mai", "Tổ chức Thương mại Thế giới"]) {
    const payload = await search(query);
    assert.equal(payload.count, 1, query);
    assert.equal(payload.records[0].id, "P101", query);
  }
  assert.match(sql, /approval_status = 'approved'/);
  assert.ok(sql.includes("source_url LIKE 'https://%'"));
  assert.ok(sql.includes("trim(body) <> ''"));
  assert.match(sql, /LIMIT 500/);
});

test("knowledge search fails closed when D1 is unavailable and rejects foreign origins", async () => {
  const noDb = await worker.fetch(request(JSON.stringify({ query: "ports" })), { ALLOWED_ORIGINS: "https://example.com" }, {});
  assert.equal(noDb.status, 503);
  const foreign = new Request("https://worker.example/api/knowledge/search", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ query: "ports" }) });
  assert.equal((await worker.fetch(foreign, { ALLOWED_ORIGINS: "https://example.com", ACCESS_ISSUER, ACCESS_AUD, KNOWLEDGE_DB: workspaceDb({}) }, {})).status, 403);
});

test("research-assist passes conservative evidence labels and provenance to AI and response", async () => {
  let messages;
  const records = [
    { id: "primary", title: "Primary source", geography: "Vietnam", claim: "Synthetic claim", summary: "Synthetic summary", body: "SYNTHETIC_PRIMARY_BODY", approval_status: "approved", evidence_status: "verified_primary", source_title: "Official notice", source_organization: "Regulator", source_url: "https://source.example/notice", published_at: "2026-01-01", effective_at: "2026-02-01", last_checked_at: "2026-03-01", reviewer: "reviewer-a", confidence_rationale: "Primary source", counter_evidence: "", unknowns: "" },
    { id: "inference", title: "Inference record", geography: "Vietnam", claim: "Synthetic inference", summary: "Derived", body: "SYNTHETIC_INFERENCE_BODY", approval_status: "approved", evidence_status: "inference", source_title: "Analysis", source_organization: "Research desk", source_url: "https://source.example/analysis", last_checked_at: "2026-03-01", confidence_rationale: "Analytical interpretation", counter_evidence: "Alternative explanation", unknowns: "Not independently confirmed" },
    { id: "unknown", title: "Unknown record", geography: "Vietnam", claim: "Unverified claim", summary: "Unknown", body: "SYNTHETIC_UNKNOWN_BODY", approval_status: "approved", source_url: "https://source.example/unknown" }
  ];
  const db = { prepare: sql => ({ all: async () => ({ results: records }) }) };
  const env = {
    ALLOWED_ORIGINS: "https://example.com",
    ACCESS_ISSUER, ACCESS_AUD,
    AI_MODEL: "test-model",
    AI: { run: async (_model, args) => { messages = args.messages; return { response: "Kết quả tham khảo." }; } },
    KNOWLEDGE_DB: workspaceDb(db)
  };
  const response = await worker.fetch(new Request("https://worker.example/api/research-assist", {
    method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json" },
    body: JSON.stringify({ question: "synthetic", workspace_id: "workspace-test" }), headers: { Origin: "https://example.com", "Content-Type": "application/json", "Cf-Access-Jwt-Assertion": token }
  }), env, {});
  assert.equal(response.status, 200);
  assert.match(messages[0].content, /classification ĐÃ XÁC NHẬN/);
  assert.match(messages[0].content, /classification NHẬN ĐỊNH/);
  assert.match(messages[0].content, /classification CHƯA XÁC NHẬN/);
  assert.match(messages[0].content, /Counter-evidence: Alternative explanation/);
  const payload = await response.json();
  assert.equal(payload.knowledge_sources[0].classification, "ĐÃ XÁC NHẬN");
  assert.equal(payload.knowledge_sources[1].classification, "NHẬN ĐỊNH");
  assert.equal(payload.knowledge_sources[2].classification, "CHƯA XÁC NHẬN");
  assert.equal(payload.knowledge_sources[0].source_title, "Official notice");
  assert.equal(payload.knowledge_sources[0].last_checked_at, "2026-03-01");
});
