import { test } from "node:test";
import assert from "node:assert/strict";
import { preferenceMemory, memoryContext } from "../modules/memory.mjs";

function mockKv() {
  const values = new Map();
  const expiries = new Map();
  return {
    values,
    expiries,
    async get(key, type) {
      const value = values.get(key);
      if (value === undefined) return null;
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key, value, options) {
      values.set(key, value);
      expiries.set(key, options?.expirationTtl);
    },
    async delete(key) { values.delete(key); }
  };
}

test("PortWay preference Memory requires verified UID and explicit consent to save", async () => {
  const kv = mockKv();
  await assert.rejects(preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "save", preferences: { language: "vi" } }), /Explicit consent required/);
  await assert.rejects(preferenceMemory({ MEMORY_KV: kv }, "", { action: "save", consent: true, preferences: { language: "vi" } }), /Verified identity required/);
  assert.equal(kv.values.size, 0);
});

test("PortWay preference Memory saves only allowlisted preferences with 30-day TTL", async () => {
  const kv = mockKv();
  const saved = await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "save", consent: true, preferences: { language: "vi", format: "brief", units: "metric" } });
  assert.deepEqual(saved, { saved: true, preferences: { language: "vi", format: "brief", units: "metric" } });
  assert.equal(kv.expiries.get("portway:preferences:v1:user-1"), 2592000);
  assert.deepEqual(await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "read", consent: true }), { preferences: { language: "vi", format: "brief", units: "metric" } });
});

test("PortWay preference Memory rejects arbitrary fields and isolates users", async () => {
  const kv = mockKv();
  await assert.rejects(preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "save", consent: true, preferences: { health: "private" } }), /Unsupported preference/);
  await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "save", consent: true, preferences: { language: "vi" } });
  assert.deepEqual(await preferenceMemory({ MEMORY_KV: kv }, "user-2", { action: "read", consent: true }), { preferences: {} });
});

test("PortWay preference Memory deletes a user's key", async () => {
  const kv = mockKv();
  await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "save", consent: true, preferences: { language: "en" } });
  assert.deepEqual(await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "delete" }), { deleted: true });
  assert.deepEqual(await preferenceMemory({ MEMORY_KV: kv }, "user-1", { action: "read", consent: true }), { preferences: {} });
});

test("PortWay preference Memory fails closed when KV is not bound", async () => {
  await assert.rejects(preferenceMemory({}, "user-1", { action: "read", consent: true }), /Memory unavailable/);
});

test("PortWay Memory isolates the same Pi user by workspace and case-sensitive zone", async () => {
  const kv = mockKv();
  await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "save", consent: true, preferences: { language: "vi" },
    workspace_id: "workspace-a", zone_key: "Zone-A"
  });
  await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "save", consent: true, preferences: { language: "en" },
    workspace_id: "workspace-a", zone_key: "zone-a"
  });
  await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "save", consent: true, preferences: { format: "detailed" },
    workspace_id: "workspace-b", zone_key: "Zone-A"
  });
  assert.equal(kv.values.size, 3);
  assert.deepEqual((await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "read", consent: true, workspace_id: "workspace-a", zone_key: "Zone-A"
  })).preferences, { language: "vi" });
  assert.deepEqual((await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "read", consent: true, workspace_id: "workspace-a", zone_key: "zone-a"
  })).preferences, { language: "en" });
  assert.deepEqual((await preferenceMemory({ MEMORY_KV: kv }, "user-1", {
    action: "read", consent: true, workspace_id: "workspace-b", zone_key: "Zone-A"
  })).preferences, { format: "detailed" });

  const fetchIdentity = async () => Response.json({ user: { uid: "user-1" } });
  const request = new Request("https://worker.example/api/research-assist", {
    headers: { Authorization: "Bearer synthetic-pi-token" }
  });
  const contextA = await memoryContext(request, { MEMORY_KV: kv }, true, fetchIdentity, {
    workspace_id: "workspace-a", zone_key: "Zone-A"
  });
  const contextB = await memoryContext(request, { MEMORY_KV: kv }, true, fetchIdentity, {
    workspace_id: "workspace-a", zone_key: "zone-a"
  });
  assert.match(contextA, /"language":"vi"/);
  assert.match(contextB, /"language":"en"/);
});
