import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { env as accessEnv, token, withIdentity, fakeDb } from "./helpers/zone-integration-fixtures.mjs";

const ORIGIN = "https://example.test";
function request(body, assertion) {
  return new Request("https://worker.example/api/memory", {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/json",
      ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {})
    },
    body: JSON.stringify(body)
  });
}
function mockKv() {
  const values = new Map();
  const expiries = new Map();
  const calls = [];
  return {
    values, expiries, calls,
    async get(key, type) {
      calls.push(["get", key]);
      const value = values.get(key);
      if (value === undefined) return null;
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key, value, options) {
      calls.push(["put", key]);
      values.set(key, value);
      expiries.set(key, options?.expirationTtl);
    },
    async delete(key) {
      calls.push(["delete", key]);
      values.delete(key);
    }
  };
}
function makeEnv(db, kv) {
  return { ...accessEnv, ALLOWED_ORIGINS: ORIGIN, KNOWLEDGE_DB: db, MEMORY_KV: kv };
}
async function call(body, assertion, db, kv) {
  const response = await worker.fetch(request(body, assertion), makeEnv(db, kv), {});
  return { response, data: await response.json() };
}

test("PORTWAY Memory rejects missing Access identity before D1 scope lookup or KV access", async () => {
  const db = fakeDb(), kv = mockKv();
  const result = await call({ action: "read", consent: true, workspace_id: "workspace-a", zone_key: "zone-a" }, null, db, kv);
  assert.equal(result.response.status, 401);
  assert.equal(db.calls.length, 0);
  assert.equal(kv.calls.length, 0);
});

test("PORTWAY Memory rejects an unauthorized zone before reading or writing KV", async () => withIdentity(async () => {
  const assertion = await token("access-user-1");
  const db = fakeDb({ zoneAllowed: false }), kv = mockKv();
  const result = await call({ action: "save", consent: true, workspace_id: "workspace-a", zone_key: "zone-b", preferences: { language: "vi" } }, assertion, db, kv);
  assert.equal(result.response.status, 404);
  assert.equal(db.calls.length, 1);
  assert.equal(kv.calls.length, 0);
}));

test("PORTWAY Memory Worker route verifies Access, scopes by workspace/zone/subject, and supports consented read/save plus deletion", async () => withIdentity(async () => {
  const db = fakeDb(), kv = mockKv();
  const userA = await token("access-user-a");
  const userB = await token("access-user-b");
  const scope = { workspace_id: "workspace-a", zone_key: "zone-a" };

  const noConsent = await call({ action: "save", ...scope, preferences: { language: "vi" } }, userA, db, kv);
  assert.equal(noConsent.response.status, 400);
  assert.equal(kv.calls.length, 0);

  const savedA = await call({ action: "save", consent: true, ...scope, preferences: { language: "vi", format: "brief" } }, userA, db, kv);
  assert.equal(savedA.response.status, 200);
  assert.equal(savedA.data.saved, true);
  const keyA = "portway:preferences:v3:workspace-a:zone-a:access-user-a";
  assert.equal(kv.expiries.get(keyA), 2592000);

  const savedB = await call({ action: "save", consent: true, ...scope, preferences: { language: "en" } }, userB, db, kv);
  assert.equal(savedB.response.status, 200);
  assert.equal(kv.values.size, 2);

  const readA = await call({ action: "read", consent: true, ...scope }, userA, db, kv);
  assert.equal(readA.response.status, 200);
  assert.deepEqual(readA.data.preferences, { language: "vi", format: "brief" });

  const deletedA = await call({ action: "delete", ...scope }, userA, db, kv);
  assert.equal(deletedA.response.status, 200);
  assert.deepEqual(deletedA.data, { deleted: true });
  assert.equal(kv.values.has(keyA), false);

  const readB = await call({ action: "read", consent: true, ...scope }, userB, db, kv);
  assert.equal(readB.response.status, 200);
  assert.deepEqual(readB.data.preferences, { language: "en" });
  assert.equal(kv.values.size, 1);
}));
