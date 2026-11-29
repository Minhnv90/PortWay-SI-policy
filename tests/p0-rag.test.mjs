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
