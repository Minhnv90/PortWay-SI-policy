import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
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
  const payload = b64({ iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: subject, exp: now + 300, nbf: now - 5, email: "owner@example.com", email_verified: true });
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
const request = (body, assertion) => new Request("https://worker.example/api/workspaces", {
  method: "POST",
  headers: { Origin: "https://example.com", "Content-Type": "application/json", ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {}) },
  body
});
const fakeDb = ({ batchError = null } = {}) => {
  const statements = [];
  return {
    statements,
    prepare(sql) { return { bind(...params) { statements.push({ sql, params }); return { sql, params }; } }; },
    async batch(items) { if (batchError) throw batchError; assert.equal(items.length, 2); return items.map(() => ({ success: true })); }
  };
};

test("POST workspace creates workspace and owner membership from verified Access subject", async () => withJwks(async () => {
  const db = fakeDb();
  const response = await worker.fetch(request(JSON.stringify({ display_name: "CAMIL Pilot", owner_subject: "attacker", workspace_id: "victim" }), await token()), { ...env, KNOWLEDGE_DB: db }, {});
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.workspace.display_name, "CAMIL Pilot");
  assert.equal(data.workspace.role, "owner");
  assert.match(data.workspace.id, /^[0-9a-f-]{36}$/i);
  assert.equal(db.statements.length, 2);
  assert.match(db.statements[0].sql, /INSERT INTO pw_workspaces/);
  assert.deepEqual(db.statements[0].params.slice(1), ["CAMIL Pilot", "verified-owner", "cloudflare_access"]);
  assert.match(db.statements[1].sql, /INSERT INTO pw_workspace_members/);
  assert.deepEqual(db.statements[1].params, [data.workspace.id, "verified-owner", "cloudflare_access"]);
  assert.match(db.statements[1].sql, /'owner', 'active'/);
}));

test("rejects missing Access assertion and ignores spoofed identity headers", async () => withJwks(async () => {
  const missing = await worker.fetch(new Request("https://worker.example/api/workspaces", { method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json", "X-Email": "owner@example.com", "X-Workspace-Id": "victim" }, body: JSON.stringify({ display_name: "Attacker workspace" }) }), { ...env, KNOWLEDGE_DB: fakeDb() }, {});
  assert.equal(missing.status, 401);
}));

test("rejects malformed JSON and invalid workspace names", async () => withJwks(async () => {
  const db = fakeDb();
  const assertion = await token();
  for (const body of ["{", "null", "[]", JSON.stringify({ display_name: "  " }), JSON.stringify({ display_name: "x".repeat(121) })]) {
    const response = await worker.fetch(request(body, assertion), { ...env, KNOWLEDGE_DB: db }, {});
    assert.equal(response.status, 400);
  }
  assert.equal(db.statements.length, 0);
}));

test("returns a safe conflict when owner already has a workspace", async () => withJwks(async () => {
  const db = fakeDb({ batchError: new Error("UNIQUE constraint failed: pw_workspaces.identity_provider, pw_workspaces.owner_subject") });
  const response = await worker.fetch(request(JSON.stringify({ display_name: "Second workspace" }), await token()), { ...env, KNOWLEDGE_DB: db }, {});
  assert.equal(response.status, 409);
  assert.doesNotMatch(await response.text(), /UNIQUE|SQL|verified-owner/);
}));

test("fails closed when staging D1 is unavailable", async () => withJwks(async () => {
  const response = await worker.fetch(request(JSON.stringify({ display_name: "Pilot" }), await token()), env, {});
  assert.equal(response.status, 503);
}));

test("rejects non-JSON media types that merely contain application/json", async () => withJwks(async () => {
  const response = await worker.fetch(new Request("https://worker.example/api/workspaces", {
    method: "POST",
    headers: {
      Origin: "https://example.com",
      "Content-Type": "text/plain; x=application/json",
      "Cf-Access-Jwt-Assertion": await token()
    },
    body: JSON.stringify({ display_name: "Must be rejected" })
  }), { ...env, KNOWLEDGE_DB: fakeDb() }, {});
  assert.equal(response.status, 415);
}));

test("valid Access identity cannot be overridden by spoofed headers or body fields", async () => withJwks(async () => {
  const db = fakeDb();
  const response = await worker.fetch(new Request("https://worker.example/api/workspaces", {
    method: "POST",
    headers: {
      Origin: "https://example.com",
      "Content-Type": "application/json; charset=utf-8",
      "Cf-Access-Jwt-Assertion": await token("verified-subject-A"),
      "X-Email": "victim@example.com",
      "X-Workspace-Id": "victim-workspace",
      "X-User-Id": "victim-user"
    },
    body: JSON.stringify({
      display_name: "A workspace",
      owner_subject: "victim-subject-B",
      workspace_id: "victim-workspace",
      userId: "victim-user",
      tenantId: "victim-tenant"
    })
  }), { ...env, KNOWLEDGE_DB: db }, {});
  assert.equal(response.status, 201);
  assert.equal(db.statements.length, 2);
  assert.deepEqual(db.statements[0].params.slice(1), [
    "A workspace", "verified-subject-A", "cloudflare_access"
  ]);
  assert.deepEqual(db.statements[1].params.slice(1), [
    "verified-subject-A", "cloudflare_access"
  ]);
}));
