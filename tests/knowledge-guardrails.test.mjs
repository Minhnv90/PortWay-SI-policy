import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const worker = fs.readFileSync(new URL("../worker.js", import.meta.url), "utf8");

test("knowledge upsert cannot approve a record", () => {
  assert.match(worker, /if \(approval === "approved"\) return Response\.json\(\{ error: "Direct approval is disabled/);
});

test("knowledge search remains restricted to approved HTTPS records with body", () => {
  assert.match(worker, /WHERE approval_status = 'approved' AND source_url LIKE 'https:\/\/%' AND trim\(body\) <> ''/);
});

test("MCP exposes only the read-only knowledge search tool", () => {
  const mcp = fs.readFileSync(new URL("../modules/knowledge-mcp.mjs", import.meta.url), "utf8");
  assert.match(mcp, /name: "search_knowledge"/);
  assert.match(mcp, /readOnlyHint: true/);
  assert.doesNotMatch(mcp, /name: "(?:write|update|delete|approve)_knowledge"/);
});
