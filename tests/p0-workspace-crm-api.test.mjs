import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { handleWorkspaceCrm } from "../modules/workspace-crm.mjs";

const env = { ACCESS_ISSUER: "https://crm-test.cloudflareaccess.com", ACCESS_AUD: "crm-audience" };
const pair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
Object.assign(jwk, { kid: "crm-test-key", alg: "RS256", use: "sig" });
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
async function signedToken(subject = "crm-user") {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", typ: "JWT", kid: jwk.kid });
  const body = b64({ iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: subject, exp: now + 300, nbf: now - 5 });
  const signing = head + "." + body;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signing));
  return signing + "." + Buffer.from(signature).toString("base64url");
}
async function withJwks(fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [jwk] });
  try { return await fn(); } finally { globalThis.fetch = original; }
}
const headers = token => ({
  Origin: "https://example.test",
  ...(token ? { "Cf-Access-Jwt-Assertion": token } : {})
});
function fakeDb({ member = true, organization = true, role = "owner" } = {}) {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          calls.push({ sql, params });
          return {
            async first() {
              if (sql.includes("FROM pw_workspace_members")) return member && params[0] === "workspace-a"
                ? { workspace_id: "workspace-a", display_name: "A", role } : null;
              if (sql.includes("FROM pw_organizations")) return organization && params[0] === "workspace-a" && params[1] === "org-a" ? { id: "org-a" } : null;
              return null;
            },
            async all() {
              if (sql.includes("FROM pw_organizations")) return { results: [{ id: "org-a", legal_name: "Example Logistics" }] };
              if (sql.includes("FROM pw_lead_opportunities")) return { results: [{ id: "lead-a", organization_id: "org-a" }] };
              return { results: [] };
            },
            async run() { return { success: true }; }
          };
        }
      };
    },
    async batch(statements) {
      calls.push({ batch: statements.length });
      return statements.map(() => ({ success: true }));
    }
  };
  return db;
}
const req = (path, method, token, body) => new Request("https://worker.example" + path, {
  method, headers: { ...headers(token), ...(body ? { "Content-Type": "application/json" } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {})
});

test("CRM endpoints reject requests without a verified Access assertion", async () => withJwks(async () => {
  const db = fakeDb();
  const response = await handleWorkspaceCrm(req("/api/organizations?workspace_id=workspace-a", "GET", null), { ...env, KNOWLEDGE_DB: db }, new URL("https://worker.example/api/organizations?workspace_id=workspace-a"), {});
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
}));

test("organization list is scoped to the verified member workspace", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations?workspace_id=workspace-a");
  const response = await handleWorkspaceCrm(req(url.pathname + url.search, "GET", token), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).organizations.map(x => x.id), ["org-a"]);
  assert.ok(db.calls.some(call => call.sql?.includes("WHERE workspace_id = ?") && call.params[0] === "workspace-a"));
}));

test("member cannot read another workspace", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations?workspace_id=workspace-b");
  const response = await handleWorkspaceCrm(req(url.pathname + url.search, "GET", token), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 403);
  assert.equal(db.calls.length, 1);
}));

test("lead creation requires organization to belong to the same workspace", async () => withJwks(async () => {
  const db = fakeDb({ organization: false });
  const token = await signedToken();
  const url = new URL("https://worker.example/api/leads");
  const response = await handleWorkspaceCrm(req(url.pathname, "POST", token, {
    workspace_id: "workspace-a", organization_id: "org-from-workspace-b", target_service: "sea freight"
  }), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 404);
  assert.equal(db.calls.length, 2);
  assert.ok(db.calls[1].sql.includes("WHERE workspace_id = ? AND id = ?"));
}));

test("organization creation stores an unverified record and appends an audit event", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations");
  const response = await handleWorkspaceCrm(req(url.pathname, "POST", token, {
    workspace_id: "workspace-a", legal_name: "New Logistics Co", website: "https://example.org"
  }), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 201);
  assert.equal((await response.json()).organization.verification_status, "unverified");
  assert.equal(db.calls.at(-1).batch, 2);
}));

test("unknown paths are not consumed by CRM handler", async () => {
  const url = new URL("https://worker.example/api/unknown");
  assert.equal(await handleWorkspaceCrm(new Request(url), {}, url, {}), null);
});


test("viewer can read but cannot create CRM records", async () => withJwks(async () => {
  const db = fakeDb({ role: "viewer" });
  const token = await signedToken();
  const getUrl = new URL("https://worker.example/api/organizations?workspace_id=workspace-a");
  const read = await handleWorkspaceCrm(req(getUrl.pathname + getUrl.search, "GET", token), { ...env, KNOWLEDGE_DB: db }, getUrl, {});
  assert.equal(read.status, 200);

  const postUrl = new URL("https://worker.example/api/organizations");
  const write = await handleWorkspaceCrm(req(postUrl.pathname, "POST", token, {
    workspace_id: "workspace-a", legal_name: "Must Not Be Created"
  }), { ...env, KNOWLEDGE_DB: db }, postUrl, {});
  assert.equal(write.status, 403);
  assert.equal(db.calls.some(call => call.batch), false);
}));

test("sales role can create a lead but not bypass organization workspace checks", async () => withJwks(async () => {
  const db = fakeDb({ role: "sales" });
  const token = await signedToken();
  const url = new URL("https://worker.example/api/leads");
  const response = await handleWorkspaceCrm(req(url.pathname, "POST", token, {
    workspace_id: "workspace-a", organization_id: "org-a", target_service: "sea freight"
  }), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 201);
  assert.equal(db.calls.at(-1).batch, 2);
}));

test("CRM rejects non-JSON request bodies before database writes", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations");
  const request = new Request(url, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "text/plain" },
    body: "workspace_id=workspace-a"
  });
  const response = await handleWorkspaceCrm(request, { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 415);
  assert.equal(db.calls.length, 1); // membership lookup only; no insert/batch
}));

test("CRM rejects oversized JSON payloads before database writes", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations");
  const request = new Request(url, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ workspace_id: "workspace-a", legal_name: "X".repeat(9000) })
  });
  const response = await handleWorkspaceCrm(request, { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 413);
  assert.equal(db.calls.length, 1); // membership lookup only; no insert/batch
}));

test("CRM rejects unsupported methods without touching the database", async () => withJwks(async () => {
  const db = fakeDb();
  const token = await signedToken();
  const url = new URL("https://worker.example/api/organizations");
  const response = await handleWorkspaceCrm(new Request(url, {
    method: "DELETE", headers: headers(token)
  }), { ...env, KNOWLEDGE_DB: db }, url, {});
  assert.equal(response.status, 405);
  assert.equal(db.calls.length, 0);
}));
