import { test } from "node:test";
import assert from "node:assert/strict";
import { preferenceMemory, memoryContext } from "../modules/memory.mjs";

function mockKv() {
  const values = new Map(), expiries = new Map();
  return {
    values, expiries,
    async get(key, type) {
      const value = values.get(key);
      if (value === undefined) return null;
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key, value, options) { values.set(key, value); expiries.set(key, options?.expirationTtl); },
    async delete(key) { values.delete(key); }
  };
}
const scope = { workspace_id: "workspace-a", zone_key: "Zone-A" };

test("PortWay Memory requires a verified Access subject and explicit consent for read/save", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await assert.rejects(preferenceMemory(env, "", { action: "save", consent: true, ...scope, preferences: { language: "vi" } }), /identity/i);
  await assert.rejects(preferenceMemory(env, "access-user-1", { action: "save", ...scope, preferences: { language: "vi" } }), /consent/i);
  await assert.rejects(preferenceMemory(env, "access-user-1", { action: "read", ...scope }), /consent/i);
  assert.equal(kv.values.size, 0);
});

test("PortWay Memory saves allowlisted preferences with a 30-day TTL in workspace/zone scope", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  const saved = await preferenceMemory(env, "access-user-1", {
    action: "save", consent: true, ...scope, preferences: { language: "vi", format: "brief", units: "metric" }
  });
  assert.deepEqual(saved, { saved: true, preferences: { language: "vi", format: "brief", units: "metric" }, expires_in_seconds: 2592000 });
  assert.equal(kv.expiries.get("portway:preferences:v3:workspace-a:Zone-A:access-user-1"), 2592000);
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, ...scope })).preferences,
    { language: "vi", format: "brief", units: "metric" });
});

test("PortWay Memory isolates different Access identities even inside the same workspace and zone", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { language: "vi" } });
  await preferenceMemory(env, "access-user-2", { action: "save", consent: true, ...scope, preferences: { language: "en" } });
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, ...scope })).preferences, { language: "vi" });
  assert.deepEqual((await preferenceMemory(env, "access-user-2", { action: "read", consent: true, ...scope })).preferences, { language: "en" });
  assert.equal(kv.values.size, 2);
});

test("PortWay Memory isolates workspaces and case-sensitive zones", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { language: "vi" } });
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, workspace_id: "workspace-a", zone_key: "zone-a", preferences: { language: "en" } });
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, workspace_id: "workspace-b", zone_key: "Zone-A", preferences: { format: "detailed" } });
  assert.equal(kv.values.size, 3);
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, ...scope })).preferences, { language: "vi" });
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, workspace_id: "workspace-a", zone_key: "zone-a" })).preferences, { language: "en" });
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, workspace_id: "workspace-b", zone_key: "Zone-A" })).preferences, { format: "detailed" });
});

test("PortWay Memory deletion does not require consent and removes only the caller key", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { language: "vi" } });
  await preferenceMemory(env, "access-user-2", { action: "save", consent: true, ...scope, preferences: { language: "en" } });
  assert.deepEqual(await preferenceMemory(env, "access-user-1", { action: "delete", ...scope }), { deleted: true });
  assert.deepEqual((await preferenceMemory(env, "access-user-1", { action: "read", consent: true, ...scope })).preferences, {});
  assert.deepEqual((await preferenceMemory(env, "access-user-2", { action: "read", consent: true, ...scope })).preferences, { language: "en" });
});

test("PortWay Memory context uses only the verified subject and authorized workspace/zone", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { language: "vi" } });
  const context = await memoryContext(env, true, scope, "access-user-1");
  assert.match(context, /"language":"vi"/);
  assert.equal(await memoryContext(env, false, scope, "access-user-1"), "");
  assert.equal(await memoryContext(env, true, scope, "unverified"), "");
});

test("PortWay Memory rejects invalid scope and arbitrary fields", async () => {
  const kv = mockKv(), env = { MEMORY_KV: kv };
  await assert.rejects(preferenceMemory(env, "access-user-1", { action: "save", consent: true, workspace_id: "workspace-a", preferences: { language: "vi" } }), /scope/i);
  await assert.rejects(preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { customer_record: "private" } }), /Unsupported/i);
  await assert.rejects(preferenceMemory(env, "access-user-1", { action: "save", consent: true, ...scope, preferences: { language: "fr" } }), /Unsupported/i);
});

test("PortWay Memory fails closed when KV is unavailable", async () => {
  await assert.rejects(preferenceMemory({}, "access-user-1", { action: "read", consent: true, ...scope }), /unavailable/i);
});
