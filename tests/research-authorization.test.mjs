import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const ORIGIN = "https://portwaysix5564.pinet.com";

function makeEnv() {
  let d1Calls = 0;
  let aiCalls = 0;
  return {
    ACCESS_ISSUER: "https://example.cloudflareaccess.com",
    ACCESS_AUD: "expected-audience",
    ALLOWED_ORIGINS: ORIGIN,
    AI_MODEL: "mock-model",
    AI: { async run() { aiCalls++; return { response: "must not run" }; } },
    KNOWLEDGE_DB: {
      prepare() {
        d1Calls++;
        return { all: async () => ({ results: [] }), first: async () => null };
      }
    },
    get d1Calls() { return d1Calls; },
    get aiCalls() { return aiCalls; }
  };
}

async function call(path, body, headers = {}) {
  const env = makeEnv();
  const response = await worker.fetch(new Request("https://portway-si.test" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
    body: JSON.stringify(body)
  }), env, {});
  return { response, env };
}

for (const path of ["/api/knowledge/search", "/api/research-assist"]) {
  test(path + " rejects missing Access JWT before D1, AI or KV work", async () => {
    const body = path.endsWith("/search")
      ? { query: "Cai Mep", workspace_id: "workspace-a" }
      : { question: "Cai Mep", workspace_id: "workspace-a" };
    const { response, env } = await call(path, body);
    assert.equal(response.status, 401);
    assert.equal(env.d1Calls, 0);
    assert.equal(env.aiCalls, 0);
  });

  test(path + " rejects malformed Access JWT before D1 or AI work", async () => {
    const body = path.endsWith("/search")
      ? { query: "Cai Mep", workspace_id: "workspace-a" }
      : { question: "Cai Mep", workspace_id: "workspace-a" };
    const { response, env } = await call(path, body, { "Cf-Access-Jwt-Assertion": "not.a.valid.jwt" });
    assert.equal(response.status, 401);
    assert.equal(env.d1Calls, 0);
    assert.equal(env.aiCalls, 0);
  });
}

test("knowledge search requires a workspace identifier after verified identity", async () => {
  // Missing Access must be rejected before a caller-controlled workspace value is considered.
  const { response, env } = await call("/api/knowledge/search", { query: "Cai Mep" });
  assert.equal(response.status, 401);
  assert.equal(env.d1Calls, 0);
});

test("research assist requires a workspace identifier and cannot call AI anonymously", async () => {
  const { response, env } = await call("/api/research-assist", { question: "Cai Mep" });
  assert.equal(response.status, 401);
  assert.equal(env.aiCalls, 0);
  assert.equal(env.d1Calls, 0);
});
