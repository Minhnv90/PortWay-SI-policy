import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker.js";

const env = {
  ALLOWED_ORIGINS: "https://example.com",
  ACCESS_ISSUER: "https://test-team.cloudflareaccess.com",
  ACCESS_AUD: "workspace-audience"
};
const b64 = value => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const pair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
Object.assign(jwk, { kid: "workspace-test-key", alg: "RS256", use: "sig" });
async function token(subject = "verified-owner") {
  const now = Math.floor(Date.now() / 1000);
  const header = b64({ alg: "RS256", typ: "JWT", kid: jwk.kid });
  const payload = b64({ iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: subject, exp: now + 300, nbf: now - 5, email: subject + "@example.com", email_verified: true });
  const signingInput = header + "." + payload;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signingInput));
  return signingInput + "." + Buffer.from(signature).toString("base64url");
}
const withJwks = async fn => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(url, env.ACCESS_ISSUER + "/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  };
  try { return await fn(); } finally { globalThis.fetch = original; }
};
const request = (body, assertion, headers = {}) => {
  const requestHeaders = { Origin: "https://example.com", "Content-Type": "application/json", ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {}) };
  for (const [key, value] of Object.entries(headers)) {
    if (value === null) delete requestHeaders[key];
    else requestHeaders[key] = value;
  }
  return new Request("https://worker.example/api/workspaces", { method: "POST", headers: requestHeaders, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) });
};
const getRequest = (assertion, headers = {}) => new Request("https://worker.example/api/workspaces", {
  method: "GET",
  headers: { Origin: "https://example.com", ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {}), ...headers }
});
const fakeDb = ({ batchError = null } = {}) => {
  const statements = [];
  return {
    statements,
    prepare(sql) { return { bind(...params) { statements.push({ sql, params }); return { sql, params }; } }; },
    async batch(items) { if (batchError) throw batchError; assert.equal(items.length, 2); return items.map(() => ({ success: true })); }
  };
};

// SQLite executes the exact checked-in migration and the actual SQL issued by the Worker.
const sqliteDb = () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/0002_commercial_workspace.sql", import.meta.url), "utf8"));
  const statements = [];
  const wrap = (sql, params = []) => ({
    sql, params,
    async run() { statements.push({ sql, params }); return sqlite.prepare(sql).run(...params); },
    async first() { statements.push({ sql, params }); return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { statements.push({ sql, params }); return { results: sqlite.prepare(sql).all(...params) }; }
  });
  return {
    statements,
    prepare(sql) { return { bind(...params) { return wrap(sql, params); } }; },
    async batch(items) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const item of items) {
          statements.push({ sql: item.sql, params: item.params });
          results.push(sqlite.prepare(item.sql).run(...item.params));
        }
        sqlite.exec("COMMIT");
        return results.map(() => ({ success: true }));
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    close() { sqlite.close(); }
  };
};

test("POST workspace creates workspace and owner membership from verified Access subject in migrated SQLite", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const response = await worker.fetch(request(JSON.stringify({ display_name: "CAMIL Pilot", owner_subject: "attacker", workspace_id: "victim" }), await token()), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 201);
    const data = await response.json();
    assert.equal(data.workspace.display_name, "CAMIL Pilot");
    assert.equal(data.workspace.role, "owner");
    assert.match(data.workspace.id, /^[0-9a-f-]{36}$/i);
    assert.equal(db.statements.length, 2);
    const stored = await db.prepare("SELECT owner_subject, identity_provider FROM pw_workspaces WHERE id = ?").bind(data.workspace.id).first();
    assert.deepEqual({ ...stored }, { owner_subject: "verified-owner", identity_provider: "cloudflare_access" });
  } finally { db.close(); }
}));

test("rejects missing Access assertion without executing database statements", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const missing = await worker.fetch(request(JSON.stringify({ display_name: "Attacker workspace" }), null, { "X-Email": "owner@example.com", "X-Workspace-Id": "victim" }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(missing.status, 401);
    assert.equal(db.statements.length, 0);
  } finally { db.close(); }
}));

test("rejects malformed JSON and invalid workspace names without database statements", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const assertion = await token();
    for (const body of ["{", "null", "[]", JSON.stringify({ display_name: "  " }), JSON.stringify({ display_name: "x".repeat(121) })]) {
      const response = await worker.fetch(request(body, assertion), { ...env, KNOWLEDGE_DB: db }, {});
      assert.equal(response.status, 400);
    }
    assert.equal(db.statements.length, 0);
  } finally { db.close(); }
}));

test("returns a real SQLite UNIQUE conflict when the same owner creates a second workspace", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const assertion = await token("unique-owner");
    const first = await worker.fetch(request(JSON.stringify({ display_name: "First workspace" }), assertion), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(first.status, 201);
    const second = await worker.fetch(request(JSON.stringify({ display_name: "Second workspace" }), assertion), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(second.status, 409);
    assert.doesNotMatch(await second.text(), /UNIQUE|SQL|unique-owner/);
    const rows = await db.prepare("SELECT id FROM pw_workspaces WHERE owner_subject = ?").bind("unique-owner").all();
    assert.equal(rows.results.length, 1);
  } finally { db.close(); }
}));

test("fails closed when staging D1 is unavailable", async () => withJwks(async () => {
  const response = await worker.fetch(request(JSON.stringify({ display_name: "Pilot" }), await token()), env, {});
  assert.equal(response.status, 503);
}));

test("rejects invalid Content-Type variants before any D1 statement", async () => withJwks(async () => {
  const invalidTypes = ["text/plain; x=application/json", "application/jsonx", "application/json, text/plain", null];
  for (const contentType of invalidTypes) {
    const db = sqliteDb();
    try {
      const headers = { "Cf-Access-Jwt-Assertion": await token() };
      headers["Content-Type"] = contentType;
      const response = await worker.fetch(request(JSON.stringify({ display_name: "Must be rejected" }), headers["Cf-Access-Jwt-Assertion"], headers), { ...env, KNOWLEDGE_DB: db }, {});
      assert.equal(response.status, 415, String(contentType));
      assert.equal(db.statements.length, 0, String(contentType));
    } finally { db.close(); }
  }
}));

test("accepts application/json with charset and rejects client-supplied identity fields", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const response = await worker.fetch(request(JSON.stringify({
      display_name: "A workspace",
      owner_subject: "victim-subject-B",
      workspace_id: "victim-workspace",
      userId: "victim-user",
      tenantId: "victim-tenant"
    }), await token("verified-subject-A"), {
      "Content-Type": "application/json; charset=utf-8",
      "X-Email": "victim@example.com",
      "X-Workspace-Id": "victim-workspace",
      "X-User-Id": "victim-user"
    }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 201);
    const data = await response.json();
    assert.match(data.workspace.id, /^[0-9a-f-]{36}$/i);
    assert.notEqual(data.workspace.id, "victim-workspace");
    const stored = await db.prepare("SELECT owner_subject FROM pw_workspaces WHERE id = ?").bind(data.workspace.id).first();
    assert.deepEqual({ ...stored }, { owner_subject: "verified-subject-A" });
    const member = await db.prepare("SELECT member_subject FROM pw_workspace_members WHERE workspace_id = ?").bind(data.workspace.id).first();
    assert.deepEqual({ ...member }, { member_subject: "verified-subject-A" });
  } finally { db.close(); }
}));

test("rejects missing Origin with valid Access JWT before any D1 statement", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const response = await worker.fetch(new Request("https://worker.example/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Cf-Access-Jwt-Assertion": await token() },
      body: JSON.stringify({ display_name: "No origin" })
    }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 403);
    assert.equal(db.statements.length, 0);
  } finally { db.close(); }
}));

test("rejects foreign Origin with valid Access JWT before any D1 statement", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const response = await worker.fetch(new Request("https://worker.example/api/workspaces", {
      method: "POST",
      headers: { Origin: "https://attacker.example", "Content-Type": "application/json", "Cf-Access-Jwt-Assertion": await token() },
      body: JSON.stringify({ display_name: "Foreign origin" })
    }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 403);
    assert.equal(db.statements.length, 0);
  } finally { db.close(); }
}));

test("verified user A creates workspace and user B cannot read it despite spoofed identity fields", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const created = await worker.fetch(request(JSON.stringify({ display_name: "A private workspace", owner_subject: "subject-B" }), await token("subject-A")), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(created.status, 201);
    const workspace = (await created.json()).workspace;
    const bResponse = await worker.fetch(getRequest(await token("subject-B"), { "X-User-Id": "subject-A", "X-Workspace-Id": workspace.id }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(bResponse.status, 200);
    const bData = await bResponse.json();
    assert.deepEqual(bData.workspaces, []);
    const aResponse = await worker.fetch(getRequest(await token("subject-A"), { "X-User-Id": "subject-B" }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(aResponse.status, 200);
    const aData = await aResponse.json();
    assert.equal(aData.workspaces.length, 1);
    assert.equal(aData.workspaces[0].id, workspace.id);
  } finally { db.close(); }
}));


test("rejects oversized workspace bodies even when Content-Length is absent or understated", async () => withJwks(async () => {
  const db = sqliteDb();
  try {
    const assertion = await token("oversized-body-owner");
    const body = JSON.stringify({ display_name: "Oversized workspace", padding: "x".repeat(4200) });
    for (const extraHeaders of [{}, { "Content-Length": "1" }]) {
      const req = request(body, assertion, extraHeaders);
      const response = await worker.fetch(req, { ...env, KNOWLEDGE_DB: db }, {});
      assert.equal(response.status, 413);
      assert.equal(db.statements.length, 0);
    }
  } finally { db.close(); }
}));


async function createAccessTokenVariant({ claims = {}, header = {}, signatureMode = "valid" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const tokenHeader = { alg: "RS256", typ: "JWT", kid: jwk.kid, ...header };
  const tokenClaims = {
    iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: "negative-test-subject",
    exp: now + 300, nbf: now - 5,
    ...claims
  };
  const encodedHeader = b64(tokenHeader);
  const encodedClaims = b64(tokenClaims);
  const signingInput = encodedHeader + "." + encodedClaims;
  if (signatureMode === "none") return encodedHeader + "." + encodedClaims + ".";
  const signature = await webcrypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signingInput)
  );
  let encodedSignature = Buffer.from(signature).toString("base64url");
  if (signatureMode === "tampered") encodedSignature = (encodedSignature[0] === "A" ? "B" : "A") + encodedSignature.slice(1);
  return signingInput + "." + encodedSignature;
}

async function assertAccessJWTRejectedBeforeD1(jwt) {
  const db = sqliteDb();
  try {
    const response = await worker.fetch(
      request(JSON.stringify({ display_name: "Must not create" }), jwt),
      { ...env, KNOWLEDGE_DB: db },
      {}
    );
    assert.equal(response.status, 401);
    assert.equal(db.statements.length, 0);
  } finally {
    db.close();
  }
}

const jwtNegativeCases = [
  ["wrong signature", () => createAccessTokenVariant({ signatureMode: "tampered" })],
  ["wrong audience", () => createAccessTokenVariant({ claims: { aud: "not-the-configured-audience" } })],
  ["wrong issuer", () => createAccessTokenVariant({ claims: { iss: "https://attacker.cloudflareaccess.com" } })],
  ["expired exp", () => createAccessTokenVariant({ claims: { exp: Math.floor(Date.now() / 1000) - 1 } })],
  ["future nbf", () => createAccessTokenVariant({ claims: { nbf: Math.floor(Date.now() / 1000) + 300 } })],
  ["alg none", () => createAccessTokenVariant({ header: { alg: "none" }, signatureMode: "none" })],
  ["HS256", () => createAccessTokenVariant({ header: { alg: "HS256" } })],
  ["unknown kid", () => createAccessTokenVariant({ header: { kid: "not-in-access-jwks" } })]
];
for (const [name, makeToken] of jwtNegativeCases) {
  test("workspace endpoint returns 401 and executes zero D1 statements for JWT: " + name, async () => withJwks(async () => {
    await assertAccessJWTRejectedBeforeD1(await makeToken());
  }));
}

test("streams a 10 MB workspace body and cancels early when Content-Length is absent", async () => withJwks(async () => {
  const db = sqliteDb();
  let emittedChunks = 0;
  let cancelled = false;
  const totalChunks = 10 * 1024;
  const stream = new ReadableStream({
    pull(controller) {
      if (emittedChunks >= totalChunks) return controller.close();
      emittedChunks += 1;
      controller.enqueue(new Uint8Array(1024).fill(65));
    },
    cancel() { cancelled = true; }
  });
  try {
    const response = await worker.fetch(request(stream, await token(), { "Content-Length": null }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 413);
    assert.equal(db.statements.length, 0);
    assert.ok(emittedChunks < totalChunks, "reader should stop before consuming the full 10 MB body");
    assert.equal(cancelled, true);
  } finally { db.close(); }
}));

test("streams a 10 MB workspace body and cancels early when Content-Length understates size", async () => withJwks(async () => {
  const db = sqliteDb();
  let emittedChunks = 0;
  let cancelled = false;
  const totalChunks = 10 * 1024;
  const stream = new ReadableStream({
    pull(controller) {
      if (emittedChunks >= totalChunks) return controller.close();
      emittedChunks += 1;
      controller.enqueue(new Uint8Array(1024).fill(65));
    },
    cancel() { cancelled = true; }
  });
  try {
    const response = await worker.fetch(request(stream, await token(), { "Content-Length": "1" }), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 413);
    assert.equal(db.statements.length, 0);
    assert.ok(emittedChunks < totalChunks, "reader should stop before consuming the full 10 MB body");
    assert.equal(cancelled, true);
  } finally { db.close(); }
}));
