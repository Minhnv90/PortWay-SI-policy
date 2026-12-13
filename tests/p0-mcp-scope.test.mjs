import test from "node:test";
import assert from "node:assert/strict";
import { knowledgeMcp } from "../modules/knowledge-mcp.mjs";

const origin = "https://example.com";
const makeRequest = (body, token = "mcp-test-token") => new Request("https://worker.example/api/mcp", {
  method: "POST",
  headers: {
    ...(token ? { Authorization: "Bearer " + token } : {}),
    Origin: origin,
    "Content-Type": "application/json"
  },
  body: JSON.stringify(body)
});
const baseEnv = {
  MCP_READ_TOKEN: "mcp-test-token",
  ALLOWED_ORIGINS: origin,
  KNOWLEDGE_DB: {}
};

test("MCP requires its dedicated read token before invoking the search adapter", async () => {
  let called = false;
  const response = await knowledgeMcp(makeRequest({
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "search_knowledge", arguments: { query: "WTO" } }
  }, ""), baseEnv, async () => {
    called = true;
    return [];
  });
  assert.equal(response.status, 401);
  assert.equal(called, false);
});

test("MCP search delegates to the Worker-provided Workspace/Zone-scoped read-only adapter", async () => {
  const scope = { workspace_id: "workspace-a", zone_key: "Zone-A" };
  let received;
  const scopedSearch = async (database, query, limit) => {
    received = { database, query, limit, scope };
    return [{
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
  };
  const response = await knowledgeMcp(makeRequest({
    jsonrpc: "2.0", id: 2, method: "tools/call",
    params: { name: "search_knowledge", arguments: { query: "WTO" } }
  }), baseEnv, scopedSearch);
  assert.equal(response.status, 200);
  assert.equal(received.database, baseEnv);
  assert.equal(received.query, "WTO");
  assert.equal(received.limit, 5);
  assert.deepEqual(received.scope, { workspace_id: "workspace-a", zone_key: "Zone-A" });
  const payload = await response.json();
  const result = JSON.parse(payload.result.content[0].text);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].classification, "ĐÃ XÁC NHẬN");
  assert.equal(result.records[0].source_url, "https://www.wto.org/example");
});

test("MCP tool advertisement is explicitly read-only", async () => {
  const response = await knowledgeMcp(makeRequest({
    jsonrpc: "2.0", id: 3, method: "tools/list"
  }), baseEnv, async () => []);
  const payload = await response.json();
  assert.equal(payload.result.tools.length, 1);
  assert.equal(payload.result.tools[0].name, "search_knowledge");
  assert.equal(payload.result.tools[0].annotations.readOnlyHint, true);
});


test("MCP rejects oversized streamed JSON and cancels the body before unbounded buffering", async () => {
  let chunks = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      if (chunks < 2) {
        chunks += 1;
        controller.enqueue(new Uint8Array(10 * 1024));
      }
    },
    cancel() {
      cancelled = true;
    }
  });
  const request = new Request("https://worker.example/api/mcp", {
    method: "POST",
    headers: {
      Authorization: "Bearer mcp-test-token",
      Origin: origin,
      "Content-Type": "application/json"
    },
    body,
    duplex: "half"
  });
  const response = await knowledgeMcp(request, baseEnv, async () => {
    throw new Error("oversized payload must not invoke search");
  });
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
});
