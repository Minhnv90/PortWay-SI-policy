import { test } from "node:test";
import assert from "node:assert/strict";
import { knowledgeMcp } from "../modules/knowledge-mcp.mjs";

const env = { MCP_READ_TOKEN: "test-only", KNOWLEDGE_DB: {} };
const rows = [
  { title: "Approved valid", approval_status: "approved", source_url: "https://source.example", body: "Evidence" },
  { title: "Draft", approval_status: "draft", source_url: "https://source.example", body: "Draft" },
  { title: "Needs review", approval_status: "needs_review", source_url: "https://source.example", body: "Unreviewed" },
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
  assert.deepEqual(result.records.map(r => r.title), ["Approved valid"]);
});
test("reject empty query", async () => assert.equal((await (await call("tools/call", { name: "search_knowledge", arguments: { query: " " } })).json()).error.code, -32602));
test("reject foreign origin", async () => assert.equal((await knowledgeMcp(new Request("https://worker.example/mcp", { method: "POST", headers: { Authorization: "Bearer test-only", Origin: "https://foreign.example" }, body: "{}" }), { ...env, ALLOWED_ORIGINS: "https://allowed.example" }, search)).status, 403));
test("reject oversized request", async () => assert.equal((await knowledgeMcp(new Request("https://worker.example/mcp", { method: "POST", headers: { Authorization: "Bearer test-only" }, body: "x".repeat(16385) }), env, search)).status, 413));
