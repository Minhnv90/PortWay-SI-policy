import test from "node:test";
import assert from "node:assert/strict";
import { knowledgeMcp } from "../modules/knowledge-mcp.mjs";

const origin = "https://example.com";
const request = () => new Request("https://worker.example/api/mcp", {
  method: "POST",
  headers: {
    Authorization: "Bearer mcp-test-token",
    Origin: origin,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "search_knowledge", arguments: { query: "WTO" } }
  })
});
const baseEnv = {
  MCP_READ_TOKEN: "mcp-test-token",
  ALLOWED_ORIGINS: origin,
  KNOWLEDGE_DB: {}
};

test("MCP search fails closed when the dedicated public Workspace/Zone is not configured", async () => {
  let called = false;
  const response = await knowledgeMcp(request(), baseEnv, async () => {
    called = true;
    return [];
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.error.code, -32603);
  assert.match(payload.error.message, /Public knowledge scope is not configured/);
  assert.equal(called, false);
});

test("MCP search is pinned to the configured public Workspace/Zone and remains read-only", async () => {
  let received;
  const env = {
    ...baseEnv,
    MCP_PUBLIC_WORKSPACE_ID: "public-workspace",
    MCP_PUBLIC_ZONE_KEY: "public"
  };
  const response = await knowledgeMcp(request(), env, async (...args) => {
    received = args;
    return [{
      id: "P101",
      title: "WTO trade facilitation",
      summary: "Public reference",
      body: "Approved public reference body",
      approval_status: "approved",
      evidence_status: "verified_primary",
      source_title: "WTO",
      source_organization: "World Trade Organization",
      source_url: "https://www.wto.org/example",
      published_at: "2026-01-01",
      effective_at: "",
      last_checked_at: "2026-12-01",
      geography: "Global",
      reviewer: "reviewer-a"
    }];
  });
  assert.equal(response.status, 200);
  assert.equal(received[0], env);
  assert.equal(received[1], "WTO");
  assert.equal(received[2], 5);
  assert.deepEqual(received[3], {
    workspace_id: "public-workspace",
    zone_key: "public"
  });
  const payload = await response.json();
  const result = JSON.parse(payload.result.content[0].text);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].classification, "ĐÃ XÁC NHẬN");
  assert.equal(result.records[0].source_url, "https://www.wto.org/example");
});
