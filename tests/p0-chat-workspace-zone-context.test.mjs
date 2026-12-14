import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../frontend/components/portway/chat-app.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../frontend/app/api/chat/route.ts", import.meta.url), "utf8");
const store = readFileSync(new URL("../frontend/components/portway/use-portway-store.ts", import.meta.url), "utf8");
const types = readFileSync(new URL("../frontend/lib/portway/types.ts", import.meta.url), "utf8");

test("PORTWAY chat loads Access-authorized workspaces and their active zones", () => {
  assert.match(source, /fetch\("\/api\/workspaces"/);
  assert.match(source, /fetch\("\/api\/workspace\/zones\?workspace_id="/);
  assert.match(source, /setWorkspaceId/);
  assert.match(source, /setZoneKey/);
  assert.match(source, /Workspace của cuộc trò chuyện/);
  assert.match(source, /Zone của cuộc trò chuyện/);
});

test("PORTWAY normal chat payload carries explicit workspace and zone scope", () => {
  assert.match(source, /workspace_id:\s*workspaceId\s*\|\|\s*undefined/);
  assert.match(source, /zone_key:\s*zoneKey\s*\|\|\s*undefined/);
  assert.match(api, /workspace_id:\s*z\.string\(\)\.min\(1\)\.max\(128\)\.optional\(\)/);
  assert.match(api, /zone_key:\s*z\.string\(\)\.min\(1\)\.max\(64\)\.optional\(\)/);
});

test("PORTWAY live Worker bridge fails closed when selected scope or Access assertion is absent", () => {
  assert.match(api, /const workerChatOrigin = hasWorkspaceScope\s*\? \(process\.env\.PORTWAY_WORKER_CHAT_ORIGIN \|\| process\.env\.PORTWAY_API_ORIGIN\)/);
  assert.match(api, /if \(!workspaceId \|\| !zoneKey\) return fail\("workspace_scope_required", 400\)/);
  assert.match(api, /if \(!accessAssertion\) return fail\("enterprise_identity_required", 401\)/);
  assert.match(api, /Cf-Access-Jwt-Assertion/);
  assert.match(api, /workspace_id: workspaceId, zone_key: zoneKey/);
});

test("PORTWAY chat scope is transient and documented as owner-verified staging integration", () => {
  assert.doesNotMatch(source, /localStorage[^\n]*(workspace|zone)|(workspace|zone)[^\n]*localStorage/i);
  const audit = readFileSync(new URL("../AI_DATA_ENGINEERING_AUDIT_2026-12-09.md", import.meta.url), "utf8");
  assert.match(audit, /Chat Workspace\/Zone selection update/);
  assert.match(audit, /owner-controlled Staging acceptance items/);
});

test("PORTWAY chat history is isolated by Workspace and case-sensitive Zone", () => {
  assert.ok(types.includes("workspaceId?: string"));
  assert.ok(types.includes("zoneKey?: string"));
  assert.ok(store.includes("scope === undefined"));
  assert.ok(store.includes("existing?.workspaceId === scope.workspaceId"));
  assert.ok(source.includes("const activeMatchesScope = Boolean(active"));
  assert.ok(source.includes("conversations.filter((conversation) => selectedScope"));
  assert.ok(source.includes("history = [...(activeMatchesScope ? messages : []), userMessage]"));
  assert.ok(source.includes("conversations={scopedConversations}"));
});

test("PORTWAY scoped chat uses the canonical staging API origin when no chat override is set", () => {
  assert.match(api, /workerChatOrigin = hasWorkspaceScope/);
  assert.match(api, /if \(hasWorkspaceScope && !workerChatOrigin\)/);
  assert.match(api, /new URL\(workerChatOrigin\)/);
});

test("PORTWAY standard Web2 chat stays on the AI Gateway when no Workspace/Zone is selected", () => {
  assert.match(api, /const hasWorkspaceScope = Boolean\(parsed\.data\.workspace_id \|\| parsed\.data\.zone_key\)/);
  assert.match(api, /const workerChatOrigin = hasWorkspaceScope\s*\?/);
  assert.match(api, /if \(workerChatOrigin\) \{/);
  assert.match(api, /if \(hasWorkspaceScope && !workerChatOrigin\)/);
});
