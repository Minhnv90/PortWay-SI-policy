import { test } from "node:test";
import assert from "node:assert/strict";
import { knowledgeMcp } from "../modules/knowledge-mcp.mjs";

const env = { MCP_READ_TOKEN: "test-only", KNOWLEDGE_DB: {} };
const rows = [
  { title: "Verified primary", approval_status: "approved", evidence_status: "verified_primary", source_url: "https://source.example/primary", body: "Evidence", source_title: "Regulator notice", source_organization: "Regulator", published_at: "2026-01-01", effective_at: "2026-02-01", last_checked_at: "2026-03-01", reviewer: "reviewer-a", geography: "Vietnam" },
  { title: "Corroborated", approval_status: "approved", evidence_status: "corroborated", source_url: "https://source.example/corroborated", body: "Cross checked" },
  { title: "Inference", approval_status: "approved", evidence_status: "inference", source_url: "https://source.example/inference", body: "Analytical note", confidence_rationale: "Derived from public data", counter_evidence: "Alternative explanation", unknowns: "Not independently measured" },
  { title: "Unverified", approval_status: "approved", evidence_status: "unverified_claim", source_url: "https://source.example/unverified", body: "Claim not verified" },
  { title: "Unknown", approval_status: "approved", source_url: "https://source.example/unknown", body: "No evidence status" },
  { title: "Draft", approval_status: "draft", evidence_status: "verified_primary", source_url: "https://source.example", body: "Draft" },
  { title: "Needs review", approval_status: "needs_review", evidence_status: "verified_primary", source_url: "https://source.example", body: "Unreviewed" },
  { title: "Empty body", approval_status: "approved", source_url: "https://source.example", body: "   " },
  { title: "HTTP", approval_status: "approved", source_url: "http://source.example", body: "Not HTTPS" },
];
const search = async () => rows;
const call = (method, params = {}, token = "test-only") => knowledgeMcp(
  new Request("https://worker.example/mcp", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }), env, search);

test("reject unauthorized", async () => assert.equal((await call("tools/list", {}, "wrong")).status, 401));
test("expose only read-only search tool", async () => assert.deepEqual((await (await call("tools/list")).json()).result.tools.map(t => t.name), ["search_knowledge"]));
test("reject invalid tool name", async () => assert.equal((await (await call("tools/call", { name: "write", arguments: { query: "x" } })).json()).error.code, -32602));
test("approved-only search also requires HTTPS and non-empty body", async () => {
  const payload = await (await call("tools/call", { name: "search_knowledge", arguments: { query: "trade" } })).json();
  const result = JSON.parse(payload.result.content[0].text);
  assert.deepEqual(result.records.map(r => r.title), ["Verified primary", "Corroborated", "Inference", "Unverified", "Unknown"]);
});
test("evidence classification is conservative and metadata is retained", async () => {
  const payload = await (await call("tools/call", { name: "search_knowledge", arguments: { query: "trade" } })).json();
  const records = JSON.parse(payload.result.content[0].text).records;
  assert.equal(records[0].classification, "ĐÃ XÁC NHẬN");
  assert.equal(records[1].classification, "ĐÃ XÁC NHẬN");
  assert.equal(records[2].classification, "NHẬN ĐỊNH");
  assert.equal(records[3].classification, "CHƯA XÁC NHẬN");
  assert.equal(records[4].classification, "CHƯA XÁC NHẬN");
  assert.equal(records[0].source_organization, "Regulator");
  assert.equal(records[0].last_checked_at, "2026-03-01");
  assert.equal(records[2].counter_evidence, "Alternative explanation");
});
test("reject empty query", async () => assert.equal((await (await call("tools/call", { name: "search_knowledge", arguments: { query: " " } })).json()).error.code, -32602));
test("reject foreign origin", async () => assert.equal((await knowledgeMcp(new Request("https://worker.example/mcp", { method: "POST", headers: { Authorization: "Bearer test-only", Origin: "https://foreign.example" }, body: "{}" }), { ...env, ALLOWED_ORIGINS: "https://allowed.example" }, search)).status, 403));
test("reject oversized request", async () => assert.equal((await knowledgeMcp(new Request("https://worker.example/mcp", { method: "POST", headers: { Authorization: "Bearer test-only" }, body: "x".repeat(16385) }), env, search)).status, 413));
