import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routeContracts = [
  ["frontend/app/api/workspace/zones/route.ts", ["GET", "POST"]],
  ["frontend/app/api/organizations/route.ts", ["GET", "POST"]],
  ["frontend/app/api/leads/route.ts", ["GET", "POST"]],
  ["frontend/app/api/rfqs/route.ts", ["GET", "POST"]],
  ["frontend/app/api/rfqs/[id]/route.ts", ["GET"]],
  ["frontend/app/api/rfqs/[id]/approve/route.ts", ["POST"]],
  ["frontend/app/api/rfqs/[id]/quotes/route.ts", ["GET", "POST"]],
];

test("CRM/RFQ browser endpoints proxy through the same-origin Worker proxy", () => {
  for (const [path, methods] of routeContracts) {
    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    assert.match(source, /proxyPortwayWorker/);
    for (const method of methods) assert.match(source, new RegExp("export function " + method + "\\("));
  }
});

test("same-origin proxy forwards only the Cloudflare Access assertion and bounds request bodies", () => {
  const source = readFileSync(new URL("../frontend/lib/portway/worker-proxy.ts", import.meta.url), "utf8");
  assert.match(source, /Cf-Access-Jwt-Assertion/);
  assert.match(source, /MAX_PROXY_BODY/);
  assert.match(source, /PORTWAY_API_ORIGIN/);
  assert.match(source, /redirect:\s*"manual"/);
});

test("Worker dispatch includes the CRM and RFQ handlers", () => {
  const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(source, /handleWorkspaceCrm/);
  assert.match(source, /handleRfq/);
});

test("optional chat-to-Worker bridge targets the RAG route and requires Access plus workspace-zone scope", () => {
  const source = readFileSync(new URL("../frontend/app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(source, /PORTWAY_WORKER_CHAT_ORIGIN/);
  assert.match(source, /\/api\/research-assist/);
  assert.match(source, /Cf-Access-Jwt-Assertion/);
  assert.match(source, /workspace_id/);
  assert.match(source, /zone_key/);
  assert.doesNotMatch(source, /portway-si-policy-staging/);
});
