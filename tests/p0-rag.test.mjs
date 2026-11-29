import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const request = (body) => new Request("https://worker.example/api/knowledge/search", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: "https://example.com" }, body
});

test("PortWay knowledge RAG rejects missing, malformed and non-object query bodies", async () => {
  const env = { ALLOWED_ORIGINS: "https://example.com", KNOWLEDGE_DB: {} };
  for (const body of ["", "{", "null", "[]", "{}", JSON.stringify({ query: " " })]) {
    const response = await worker.fetch(request(body), env, {});
    assert.equal(response.status, body === "" || body === "{" ? 400 : 400);
  }
});

test("RAG search is parameterized and limits to approved HTTPS non-empty sources", async () => {
  let sql, params;
  const resultRow = { id: "synthetic", title: "Verified port source", approval_status: "approved", source_url: "https://example.org/source", body: "synthetic test evidence" };
  const db = { prepare: statement => { sql = statement; return { bind: (...values) => { params = values; return { all: async () => ({ results: [resultRow] }) }; } }; } };
  const response = await worker.fetch(request(JSON.stringify({ query: "Cái Mép logistics" })), { ALLOWED_ORIGINS: "https://example.com", KNOWLEDGE_DB: db }, {});
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.mode, "approved_records_keyword_search");
  assert.equal(payload.count, 1);
  assert.equal(payload.records[0].id, "synthetic");
  assert.match(sql, /approval_status = 'approved'/);
  assert.match(sql, /source_url LIKE 'https:\/\/%'/);
  assert.match(sql, /trim\(body\) <> ''/);
  assert.match(sql, /LIMIT \?/);
  assert.ok(params.includes("%logistics%"));
  assert.ok(!sql.includes("logistics"));
  assert.ok(!sql.includes("Cái Mép"));
});

test("knowledge search fails closed when D1 is unavailable and rejects foreign origins", async () => {
  const noDb = await worker.fetch(request(JSON.stringify({ query: "ports" })), { ALLOWED_ORIGINS: "https://example.com" }, {});
  assert.equal(noDb.status, 503);
  const foreign = new Request("https://worker.example/api/knowledge/search", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ query: "ports" }) });
  assert.equal((await worker.fetch(foreign, { ALLOWED_ORIGINS: "https://example.com", KNOWLEDGE_DB: {} }, {})).status, 403);
});

test("research-assist passes conservative evidence labels and provenance to AI and response", async () => {
  let messages;
  const records = [
    { id: "primary", title: "Primary source", geography: "Vietnam", claim: "Synthetic claim", summary: "Synthetic summary", body: "SYNTHETIC_PRIMARY_BODY", approval_status: "approved", evidence_status: "verified_primary", source_title: "Official notice", source_organization: "Regulator", source_url: "https://source.example/notice", published_at: "2026-01-01", effective_at: "2026-02-01", last_checked_at: "2026-03-01", reviewer: "reviewer-a", confidence_rationale: "Primary source", counter_evidence: "", unknowns: "" },
    { id: "inference", title: "Inference record", geography: "Vietnam", claim: "Synthetic inference", summary: "Derived", body: "SYNTHETIC_INFERENCE_BODY", approval_status: "approved", evidence_status: "inference", source_title: "Analysis", source_organization: "Research desk", source_url: "https://source.example/analysis", last_checked_at: "2026-03-01", confidence_rationale: "Analytical interpretation", counter_evidence: "Alternative explanation", unknowns: "Not independently confirmed" },
    { id: "unknown", title: "Unknown record", geography: "Vietnam", claim: "Unverified claim", summary: "Unknown", body: "SYNTHETIC_UNKNOWN_BODY", approval_status: "approved", source_url: "https://source.example/unknown" }
  ];
  const db = { prepare: sql => ({ bind: (...params) => ({ all: async () => ({ results: records }) }) }) };
  const env = {
    ALLOWED_ORIGINS: "https://example.com",
    AI_MODEL: "test-model",
    AI: { run: async (_model, args) => { messages = args.messages; return { response: "Kết quả tham khảo." }; } },
    KNOWLEDGE_DB: db
  };
  const response = await worker.fetch(new Request("https://worker.example/api/research-assist", {
    method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json" },
    body: JSON.stringify({ question: "Nghiên cứu dữ liệu cảng giả lập" })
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
