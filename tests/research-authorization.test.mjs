import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../worker.js";

const ORIGIN = "https://portwaysix5564.pinet.com";
const ACCESS_ISSUER = "https://portway-rag-test.cloudflareaccess.com";
const ACCESS_AUD = "portway-rag-test-audience";
const keyPair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const publicJwk = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);
Object.assign(publicJwk, { kid: "portway-rag-test-key", alg: "RS256", use: "sig" });
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) === ACCESS_ISSUER + "/cdn-cgi/access/certs") {
    return Response.json({ keys: [publicJwk] });
  }
  return originalFetch(input, init);
};

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
async function token(claimOverrides = {}, tamperSignature = false) {
  const header = encode({ alg: "RS256", typ: "JWT", kid: "portway-rag-test-key" });
  const claims = encode({
    iss: ACCESS_ISSUER,
    aud: ACCESS_AUD,
    sub: "active-member-subject",
    exp: Math.floor(Date.now() / 1000) + 3600,
    nbf: Math.floor(Date.now() / 1000) - 10,
    ...claimOverrides
  });
  const input = header + "." + claims;
  const signature = new Uint8Array(await webcrypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(input)
  ));
  if (tamperSignature) signature[0] ^= 0xff;
  return input + "." + Buffer.from(signature).toString("base64url");
}

function makeEnv({ membership = true } = {}) {
  const calls = { membership: 0, knowledge: 0, ai: 0, memory: 0 };
  const env = {
    ACCESS_ISSUER,
    ACCESS_AUD,
    ALLOWED_ORIGINS: ORIGIN,
    AI_MODEL: "mock-model",
    AI: { async run() { calls.ai++; return { response: "synthetic test answer" }; } },
    KNOWLEDGE_DB: {
      prepare(sql) {
        if (sql.includes("pw_workspace_members")) {
          return {
            bind(workspaceId, provider, subject) {
              return {
                async first() {
                  calls.membership++;
                  if (!membership || workspaceId !== "workspace-a" ||
                      provider !== "cloudflare_access" || subject !== "active-member-subject") return null;
                  return { workspace_id: "workspace-a", display_name: "Synthetic Workspace", role: "owner" };
                }
              };
            }
          };
        }
        calls.knowledge++;
        return { bind() { return this; }, async all() { return { results: [] }; }, async first() { return null; } };
      }
    }
  };
  return { env, calls };
}

async function call(path, body, assertion, options = {}) {
  const { env, calls } = makeEnv(options);
  const headers = { "Content-Type": "application/json", Origin: ORIGIN };
  if (assertion) headers["Cf-Access-Jwt-Assertion"] = assertion;
  const response = await worker.fetch(new Request("https://portway-si.test" + path, {
    method: "POST", headers, body: JSON.stringify(body)
  }), env, {});
  return { response, calls };
}

const endpoints = [
  { path: "/api/knowledge/search", body: { query: "Cai Mep", workspace_id: "workspace-a" } },
  { path: "/api/research-assist", body: { question: "Cai Mep", workspace_id: "workspace-a" } }
];

for (const endpoint of endpoints) {
  test(endpoint.path + " rejects missing Access JWT before membership, knowledge or AI work", async () => {
    const { response, calls } = await call(endpoint.path, endpoint.body);
    assert.equal(response.status, 401);
    assert.deepEqual(calls, { membership: 0, knowledge: 0, ai: 0, memory: 0 });
  });

  test(endpoint.path + " rejects malformed Access JWT before D1 or AI work", async () => {
    const { response, calls } = await call(endpoint.path, endpoint.body, "not.a.valid.jwt");
    assert.equal(response.status, 401);
    assert.equal(calls.membership, 0);
    assert.equal(calls.knowledge, 0);
    assert.equal(calls.ai, 0);
  });

  test(endpoint.path + " rejects wrong audience before D1 or AI work", async () => {
    const assertion = await token({ aud: "wrong-audience" });
    const { response, calls } = await call(endpoint.path, endpoint.body, assertion);
    assert.equal(response.status, 401);
    assert.equal(calls.membership, 0);
    assert.equal(calls.knowledge, 0);
    assert.equal(calls.ai, 0);
  });

  test(endpoint.path + " rejects expired JWT before D1 or AI work", async () => {
    const assertion = await token({ exp: Math.floor(Date.now() / 1000) - 60 });
    const { response, calls } = await call(endpoint.path, endpoint.body, assertion);
    assert.equal(response.status, 401);
    assert.equal(calls.membership, 0);
    assert.equal(calls.knowledge, 0);
    assert.equal(calls.ai, 0);
  });

  test(endpoint.path + " rejects invalid RSA signature before D1 or AI work", async () => {
    const assertion = await token({}, true);
    const { response, calls } = await call(endpoint.path, endpoint.body, assertion);
    assert.equal(response.status, 401);
    assert.equal(calls.membership, 0);
    assert.equal(calls.knowledge, 0);
    assert.equal(calls.ai, 0);
  });

  test(endpoint.path + " rejects inactive or foreign workspace membership before knowledge or AI work", async () => {
    const assertion = await token();
    const { response, calls } = await call(endpoint.path, endpoint.body, assertion, { membership: false });
    assert.equal(response.status, 403);
    assert.equal(calls.membership, 1);
    assert.equal(calls.knowledge, 0);
    assert.equal(calls.ai, 0);
  });

  test(endpoint.path + " accepts a signed identity with active membership", async () => {
    const assertion = await token();
    const { response, calls } = await call(endpoint.path, endpoint.body, assertion);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(calls.membership, 1);
    assert.equal(calls.knowledge, 1);
    if (endpoint.path === "/api/research-assist") assert.equal(calls.ai, 1);
    else assert.equal(calls.ai, 0);
  });
}

test("missing workspace_id is rejected after authentication but before knowledge retrieval", async () => {
  const assertion = await token();
  const { response, calls } = await call("/api/knowledge/search", { query: "Cai Mep" }, assertion);
  assert.equal(response.status, 400);
  assert.equal(calls.membership, 0);
  assert.equal(calls.knowledge, 0);
});

test("wrong workspace identifier cannot access another workspace", async () => {
  const assertion = await token();
  const { response, calls } = await call(
    "/api/knowledge/search",
    { query: "Cai Mep", workspace_id: "workspace-b" },
    assertion
  );
  assert.equal(response.status, 403);
  assert.equal(calls.membership, 1);
  assert.equal(calls.knowledge, 0);
});
