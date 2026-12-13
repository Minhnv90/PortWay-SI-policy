import test from "node:test";
import assert from "node:assert/strict";
import { handleRfq } from "../modules/rfq-api.mjs";
import { env, token, withIdentity, fakeDb, request } from "./helpers/zone-integration-fixtures.mjs";

const get = (path, assertion) => request(path, "GET", assertion);
const post = (path, assertion, body) => request(path, "POST", assertion, body);
const call = (req, db) => handleRfq(req, { ...env, KNOWLEDGE_DB: db }, new URL(req.url), {});
const scope = { workspace_id: "workspace-a", zone_key: "zone-a" };

test("RFQ rejects missing Cloudflare Access identity before database access", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/rfqs?workspace_id=workspace-a&zone_key=zone-a"), db);
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
}));

test("RFQ requires explicit workspace and zone scope", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/rfqs?workspace_id=workspace-a", await token()), db);
  assert.equal(response.status, 400);
  assert.equal(db.calls.length, 0);
}));

test("RFQ listing is zone-scoped and rejects unauthorized zone membership", async () => withIdentity(async () => {
  const db = fakeDb({ zoneAllowed: false });
  const response = await call(get("/api/rfqs?workspace_id=workspace-a&zone_key=zone-b", await token()), db);
  assert.equal(response.status, 403);
  assert.equal(db.calls.length, 1);
}));

test("RFQ creation writes parent, line items and audit atomically in the selected zone", async () => withIdentity(async () => {
  const db = fakeDb({ role: "sales" });
  const response = await call(post("/api/rfqs", await token(), {
    ...scope, title: "Cái Mép to Dubai", origin: "Cái Mép", destination: "Jebel Ali",
    items: [{ service_category: "sea freight", quantity: 1, quantity_unit: "container" }]
  }), db);
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.rfq.status, "draft");
  assert.equal(result.rfq.zone_key, "zone-a");
  assert.equal(db.calls.at(-1).batch, 3);
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_rfqs") && call.sql.includes("zone_key")));
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_rfq_items") && call.sql.includes("zone_key")));
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_audit_events") && call.sql.includes("zone_key")));
}));

test("RFQ viewer may read but cannot create", async () => withIdentity(async () => {
  const db = fakeDb({ role: "viewer" });
  const assertion = await token();
  const read = await call(get("/api/rfqs?workspace_id=workspace-a&zone_key=zone-a", assertion), db);
  assert.equal(read.status, 200);
  const write = await call(post("/api/rfqs", assertion, {
    ...scope, title: "X", origin: "A", destination: "B", items: [{ service_category: "road" }]
  }), db);
  assert.equal(write.status, 403);
  assert.equal(db.calls.some(call => call.batch), false);
}));

test("RFQ detail and child line items are constrained to the same zone", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(get("/api/rfqs/rfq-a?workspace_id=workspace-a&zone_key=zone-a", await token()), db);
  assert.equal(response.status, 200);
  assert.ok(db.calls.some(call => call.sql?.includes("FROM pw_rfqs WHERE workspace_id = ? AND zone_key = ? AND id = ?")));
  assert.ok(db.calls.some(call => call.sql?.includes("FROM pw_rfq_items WHERE workspace_id = ? AND zone_key = ? AND rfq_id = ?")));
}));

test("only owner/admin can approve and approval records no external dispatch", async () => withIdentity(async () => {
  const salesDb = fakeDb({ role: "sales" });
  const denied = await call(post("/api/rfqs/rfq-a/approve", await token(), scope), salesDb);
  assert.equal(denied.status, 403);
  const ownerDb = fakeDb({ role: "owner" });
  const approved = await call(post("/api/rfqs/rfq-a/approve", await token(), scope), ownerDb);
  assert.equal(approved.status, 200);
  const data = await approved.json();
  assert.equal(data.status, "approved_to_send");
  assert.match(data.note, /no email or external dispatch/i);
  assert.equal(ownerDb.calls.at(-1).batch, 2);
  assert.ok(ownerDb.calls.some(call => call.sql?.includes("UPDATE pw_rfqs") && call.sql.includes("zone_key = ?")));
}));

test("RFQ refuses to link a route study or organization from another zone", async () => withIdentity(async () => {
  const orgDb = fakeDb({ organization: false });
  const org = await call(post("/api/rfqs", await token(), {
    ...scope, title: "X", origin: "A", destination: "B", organization_id: "org-b",
    items: [{ service_category: "road" }]
  }), orgDb);
  assert.equal(org.status, 404);
  const routeDb = fakeDb({ route: false });
  const route = await call(post("/api/rfqs", await token(), {
    ...scope, title: "X", origin: "A", destination: "B", route_study_id: "route-b",
    items: [{ service_category: "road" }]
  }), routeDb);
  assert.equal(route.status, 404);
}));

test("quote intake requires an organization in the same zone and writes audit atomically", async () => withIdentity(async () => {
  const db = fakeDb();
  const response = await call(post("/api/rfqs/rfq-a/quotes", await token(), {
    ...scope, provider_name: "Carrier Example", currency: "USD", subtotal: 1200, tax_amount: 0, total_amount: 1200
  }), db);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).quote.status, "received");
  assert.equal(db.calls.at(-1).batch, 2);
  assert.ok(db.calls.some(call => call.sql?.includes("INSERT INTO pw_quotes") && call.sql.includes("zone_key")));
}));

test("quote provider organization cannot cross a zone boundary", async () => withIdentity(async () => {
  const db = fakeDb({ organization: false });
  const response = await call(post("/api/rfqs/rfq-a/quotes", await token(), {
    ...scope, provider_organization_id: "org-from-zone-b", currency: "VND", total_amount: 100
  }), db);
  assert.equal(response.status, 404);
}));

test("RFQ rejects empty line items and unsupported methods", async () => withIdentity(async () => {
  const db = fakeDb();
  const invalid = await call(post("/api/rfqs", await token(), {
    ...scope, title: "X", origin: "A", destination: "B", items: []
  }), db);
  assert.equal(invalid.status, 400);
  const unsupported = await call(request("/api/rfqs", "DELETE", await token()), db);
  assert.equal(unsupported.status, 405);
}));


test("RFQ rejects oversized streamed JSON and cancels the request body before buffering it", async () => withIdentity(async () => {
  let pulls = 0;
  let cancelled = false;
  const assertion = await token();
  const body = new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(16 * 1024));
    },
    cancel() {
      cancelled = true;
    }
  });
  const req = new Request("https://worker.example/api/rfqs", {
    method: "POST",
    headers: { ...((await import("./helpers/zone-integration-fixtures.mjs")).headers)(assertion), "Content-Type": "application/json" },
    body,
    duplex: "half"
  });
  const response = await call(req, fakeDb({ role: "sales" }));
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.ok(pulls <= 2, "parser must stop reading as soon as the byte limit is exceeded");
}));
