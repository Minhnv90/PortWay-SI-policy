import test from "node:test";
import assert from "node:assert/strict";
import { handleWorkspaceCrm } from "../modules/workspace-crm.mjs";
import { env, token, withIdentity, fakeDb, request } from "./helpers/zone-integration-fixtures.mjs";

const get = (path, assertion) => request(path, "GET", assertion);
const post = (path, assertion, body) => request(path, "POST", assertion, body);
const call = (req, db) => handleWorkspaceCrm(req, { ...env, KNOWLEDGE_DB: db }, new URL(req.url), {});

test("CRM rejects missing Cloudflare Access identity before database access", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/organizations?workspace_id=workspace-a&zone_key=zone-a"), db);
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
}));

test("CRM requires explicit workspace and zone scope", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/organizations?workspace_id=workspace-a", await token()), db);
  assert.equal(response.status, 400);
  assert.equal(db.calls.length, 0);
}));

test("CRM organization reads are scoped to the authorized zone", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/organizations?workspace_id=workspace-a&zone_key=zone-a", await token()), db);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).organizations.map(row => row.id), ["org-a"]);
  assert.ok(db.calls.some(call => call.sql?.includes("workspace_id = ? AND zone_key = ?") && call.params[0] === "workspace-a" && call.params[1] === "zone-a"));
}));

test("CRM denies a workspace member without membership in the requested zone", async () => withIdentity(async () => {
  const db = fakeDb({ zoneAllowed: false });
  const response = await call(get("/api/organizations?workspace_id=workspace-a&zone_key=zone-b", await token()), db);
  assert.equal(response.status, 403);
  assert.equal(db.calls.length, 1);
}));

test("CRM viewer can read but cannot create records", async () => withIdentity(async () => {
  const db = fakeDb({ role: "viewer" });
  const assertion = await token();
  const read = await call(get("/api/leads?workspace_id=workspace-a&zone_key=zone-a", assertion), db);
  assert.equal(read.status, 200);
  const write = await call(post("/api/organizations", assertion, { workspace_id: "workspace-a", zone_key: "zone-a", legal_name: "Blocked Co" }), db);
  assert.equal(write.status, 403);
  assert.equal(db.calls.some(call => call.batch), false);
}));

test("CRM organization creation writes the organization and audit in one zone-scoped batch", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(post("/api/organizations", await token(), {
    workspace_id: "workspace-a", zone_key: "zone-a", legal_name: "New Logistics Co", website: "https://example.org"
  }), db);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).organization.verification_status, "unverified");
  assert.equal(db.calls.at(-1).batch, 2);
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_organizations") && call.sql.includes("zone_key")));
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_audit_events") && call.sql.includes("zone_key")));
}));

test("CRM refuses to attach a lead to an organization in another zone", async () => withIdentity(async () => {
  const db = fakeDb({ organization: false });
  const response = await call(post("/api/leads", await token(), {
    workspace_id: "workspace-a", zone_key: "zone-a", organization_id: "org-from-zone-b", target_service: "sea freight"
  }), db);
  assert.equal(response.status, 404);
  assert.equal(db.calls.some(call => call.batch), false);
}));

test("CRM lead creation checks and writes the exact same workspace zone", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(post("/api/leads", await token(), {
    workspace_id: "workspace-a", zone_key: "zone-a", organization_id: "org-a", target_service: "sea freight"
  }), db);
  assert.equal(response.status, 201);
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_lead_opportunities") && call.sql.includes("zone_key")));
  assert.equal(db.calls.at(-1).batch, 2);
}));

test("CRM rejects non-JSON and oversized requests before database writes", async () => withIdentity(async () => {
  const db = fakeDb();
  const assertion = await token();
  const nonJson = new Request("https://worker.example/api/organizations", { method: "POST", headers: { Origin: "https://example.test", "Cf-Access-Jwt-Assertion": assertion, "Content-Type": "text/plain" }, body: "bad" });
  assert.equal((await call(nonJson, db)).status, 415);
  const oversized = post("/api/organizations", assertion, { workspace_id: "workspace-a", zone_key: "zone-a", legal_name: "X".repeat(9000) });
  assert.equal((await call(oversized, db)).status, 413);
  assert.equal(db.calls.length, 0);
}));

test("CRM cancels oversized streamed bodies instead of buffering the full request", async () => withIdentity(async () => {
  const db = fakeDb();
  const assertion = await token();
  let cancelled = false;
  let emitted = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (emitted === 0) { controller.enqueue(new Uint8Array(8192)); emitted += 1; }
      else if (emitted === 1) { controller.enqueue(new Uint8Array(1)); emitted += 1; }
      // Keep the stream open so reader.cancel() is observable.
    },
    cancel() { cancelled = true; }
  });
  const oversized = {
    url: "https://worker.example/api/organizations",
    method: "POST",
    headers: new Headers({ Origin: "https://example.test", "Cf-Access-Jwt-Assertion": assertion, "Content-Type": "application/json" }),
    body: stream
  };
  const response = await call(oversized, db);
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.equal(db.calls.length, 0);
}));
