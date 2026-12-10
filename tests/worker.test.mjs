import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const frontendSource = await readFile(new URL("../index.html", import.meta.url), "utf8");
const stagingConfig = await readFile(new URL("../wrangler.staging.toml", import.meta.url), "utf8");
const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const ORIGIN = "https://portwaysix5564.pinet.com";
const request = (path, { method = "POST", body, origin = ORIGIN, headers = {} } = {}) =>
  new Request("https://portway-si.test" + path, {
    method,
    headers: { ...(origin ? { Origin: origin } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {})
  });
function env(overrides = {}) {
  let limiterCalls = 0, aiCalls = 0, systemPrompt = "";
  const value = {
    ALLOWED_ORIGINS: ORIGIN, AI_MODEL: "@cf/google/gemma-4-26b-a4b-it",
    AI_RATE_LIMITER: { async limit() { limiterCalls++; return { success: true }; } },
    AI: { async run(model, input) { aiCalls++; systemPrompt = input.messages[0].content; return { response: "Kết quả nghiên cứu thử nghiệm.", usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }; } },
    ...overrides
  };
  return { value, calls: () => ({ limiterCalls, aiCalls }), prompt: () => systemPrompt };
}
const ip = { "CF-Connecting-IP": "203.0.113.20" };
const validBody = { question: "Checklist xuất hàng từ Cái Mép đi Jebel Ali" };

test("status endpoint is online and does not invoke AI", async () => {
  const e = env(); const res = await worker.fetch(request("/api/status", { method: "GET", origin: null }), e.value);
  assert.equal(res.status, 200); const status = await res.json(); assert.equal(status.status, "online");
  assert.equal(status.rate_limiter_configured, true); assert.equal(status.knowledge_db_configured, false); assert.equal(status.ai_model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(e.calls().aiCalls, 0);
});
test("allowed CORS preflight returns 204", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { method: "OPTIONS" }), e.value);
  assert.equal(res.status, 204); assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
});
test("disallowed origin is rejected before AI", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { origin: "https://evil.example", body: validBody }), e.value);
  assert.equal(res.status, 403); assert.equal(e.calls().aiCalls, 0);
});
test("missing limiter fails closed", async () => {
  const e = env({ AI_RATE_LIMITER: undefined }); const res = await worker.fetch(request("/api/research-assist", { body: validBody, headers: ip }), e.value);
  assert.equal(res.status, 503); assert.equal((await res.json()).code, "AI_RATE_LIMITER_MISSING"); assert.equal(e.calls().aiCalls, 0);
});
test("missing client IP fails closed", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { body: validBody }), e.value);
  assert.equal(res.status, 503); assert.equal(e.calls().limiterCalls, 0); assert.equal(e.calls().aiCalls, 0);
});
test("rate limiter denial returns 429 and invokes limiter once", async () => {
  let calls = 0; const e = env({ AI_RATE_LIMITER: { async limit() { calls++; return { success: false }; } } });
  const res = await worker.fetch(request("/api/research-assist", { body: validBody, headers: ip }), e.value);
  assert.equal(res.status, 429); assert.equal(res.headers.get("Retry-After"), "60"); assert.equal(calls, 1); assert.equal(e.calls().aiCalls, 0);
});
test("rate limiter exception returns 503 and never invokes AI", async () => {
  let calls = 0; const e = env({ AI_RATE_LIMITER: { async limit() { calls++; throw new Error("simulated"); } } });
  const res = await worker.fetch(request("/api/research-assist", { body: validBody, headers: ip }), e.value);
  assert.equal(res.status, 503); assert.equal(calls, 1); assert.equal(e.calls().aiCalls, 0);
});
test("valid research request invokes limiter and AI exactly once", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { body: validBody, headers: ip }), e.value);
  assert.equal(res.status, 200); const data = await res.json();
  assert.match(data.answer, /nghiên cứu thử nghiệm/); assert.equal(e.calls().limiterCalls, 1); assert.equal(e.calls().aiCalls, 1);
  assert.equal(data.evidence_count, 0); assert.equal(data.usage.total_tokens, 30);
});
test("empty question is rejected", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { body: { question: " " }, headers: ip }), e.value);
  assert.equal(res.status, 400); assert.equal(e.calls().aiCalls, 0);
});
test("oversized question is rejected", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { body: { question: "x".repeat(8001) }, headers: ip }), e.value);
  assert.equal(res.status, 400); assert.equal(e.calls().aiCalls, 0);
});
test("knowledge search requires D1 binding", async () => {
  const e = env({ KNOWLEDGE_DB: undefined }); const res = await worker.fetch(request("/api/knowledge/search", { body: { query: "logistics" } }), e.value);
  assert.equal(res.status, 503);
});
test("knowledge search selects approved records only", async () => {
  let sql = ""; const db = { prepare(s) { sql = s; return { bind() { return { async all() { return { results: [{ id: "verified-record" }] }; } }; } }; } };
  const e = env({ KNOWLEDGE_DB: db }); const res = await worker.fetch(request("/api/knowledge/search", { body: { query: "Cai Mep logistics" } }), e.value);
  assert.equal(res.status, 200); assert.match(sql, /approval_status = 'approved'/); assert.equal((await res.json()).records[0].id, "verified-record");
});
test("admin requires a valid bearer token", async () => {
  const e = env({ KNOWLEDGE_DB: {}, KNOWLEDGE_ADMIN_TOKEN: "secret" });
  const res = await worker.fetch(request("/api/admin/knowledge/upsert", { body: { record: { id: "x", title: "x", body: "x" } } }), e.value);
  assert.equal(res.status, 401);
});
test("approved records require source provenance and evidence status", async () => {
  const e = env({ KNOWLEDGE_DB: {}, KNOWLEDGE_ADMIN_TOKEN: "secret" });
  const res = await worker.fetch(request("/api/admin/knowledge/upsert", { body: { record: { id: "x", title: "x", body: "x", approval_status: "approved" } }, headers: { Authorization: "Bearer secret" } }), e.value);
  assert.equal(res.status, 400); assert.match((await res.json()).error, /Approved PortWay records require/);
});
test("unsupported port weather identifier is rejected without upstream call", async () => {
  const e = env(); const res = await worker.fetch(request("/api/port-weather?port=unknown", { method: "GET" }), e.value);
  assert.equal(res.status, 400);
});
test("Pi verification requires a bearer token", async () => {
  const e = env(); const res = await worker.fetch(request("/api/pi/verify", { body: {} }), e.value);
  assert.equal(res.status, 401);
});

test("JSON null body is rejected by research-assist", async () => {
  const e = env(); const res = await worker.fetch(request("/api/research-assist", { body: "null", headers: ip }), e.value);
  assert.equal(res.status, 400); assert.equal(e.calls().aiCalls, 0);
});
test("JSON null body is rejected by knowledge search", async () => {
  const e = env({ KNOWLEDGE_DB: {} }); const res = await worker.fetch(request("/api/knowledge/search", { body: "null" }), e.value);
  assert.equal(res.status, 400);
});
test("JSON null body is rejected by admin upsert", async () => {
  const e = env({ KNOWLEDGE_DB: {}, KNOWLEDGE_ADMIN_TOKEN: "token" });
  const res = await worker.fetch(request("/api/admin/knowledge/upsert", { body: "null", headers: { Authorization: "Bearer token" } }), e.value);
  assert.equal(res.status, 400);
});
 
test("D1 migration contains every knowledge field used by the Worker", async () => {
  const migration = await readFile(new URL("../migrations/0001_knowledge.sql", import.meta.url), "utf8");
  const fieldDeclaration = source.match(/const KNOWLEDGE_FIELDS = \[(.*?)\];/s);
  assert.ok(fieldDeclaration, "Worker knowledge field declaration must exist");
  const workerFields = [...fieldDeclaration[1].matchAll(/"([a-z_]+)"/g)].map(match => match[1]);
  const schemaColumns = [...migration.matchAll(/^\s{2}([a-z_]+)\s+(?:TEXT|INTEGER|REAL|BLOB)\b/gm)].map(match => match[1]);
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS portway_knowledge"));
  assert.deepEqual(workerFields.filter(field => !schemaColumns.includes(field)), []);
});


test("AI provider failure returns a correlation ID and logs only sanitized diagnostics", async () => {
  const captured = [];
  const originalError = console.error;
  console.error = (...args) => captured.push(args);
  try {
    const e = env({
      AI: {
        async run() {
          const error = new Error("sensitive prompt text must not be logged");
          error.code = 5028;
          error.status = 410;
          throw error;
        }
      }
    });
    const res = await worker.fetch(request("/api/research-assist", { body: validBody, headers: ip }), e.value);
    const data = await res.json();
    assert.equal(res.status, 502);
    assert.match(data.request_id, /^[0-9a-f-]{36}$/i);
    assert.equal(res.headers.get("X-Request-ID"), data.request_id);
    assert.equal(captured.length, 1);
    assert.equal(captured[0][0], "PORTWAY_AI_GENERATION_FAILED");
    assert.equal(captured[0][1].requestId, data.request_id);
    assert.equal(captured[0][1].errorCode, "5028");
    assert.equal(captured[0][1].httpStatus, 410);
    assert.equal(JSON.stringify(captured).includes("sensitive prompt text"), false);
  } finally {
    console.error = originalError;
  }
});

test("frontend keeps production as default and routes only explicit api=staging to staging Worker", () => {
  assert.match(frontendSource, /new URLSearchParams\(window\.location\.search\)\.get\("api"\)/);
  assert.match(frontendSource, /apiMode==="staging"\?"https:\/\/portway-si-staging\.nguyenminh2290\.workers\.dev":"https:\/\/portway-si-policy\.nguyenminh2290\.workers\.dev"/);
  assert.match(frontendSource, /data\.request_id\?" · Mã tra cứu: "/);
});

test("staging Wrangler config is isolated and persists Worker logs without secrets", () => {
  assert.match(stagingConfig, /^name = "portway-si-staging"$/m);
  assert.match(stagingConfig, /https:\/\/portway-si-frontend-staging\.nguyenminh2290\.workers\.dev/);
  assert.match(stagingConfig, /database_name = "portway-si-staging"/);
  assert.match(stagingConfig, /database_id = "63a484b4-ab0f-4f9f-a299-78fca28f6755"/);
  assert.match(stagingConfig, /binding = "MEMORY_KV"\s+id = "6b09f0ac73b5454b8940b0b11ec5603f"/);
  assert.match(stagingConfig, /namespace_id = "2003"/);
  assert.match(stagingConfig, /invocation_logs = true/);
  assert.match(stagingConfig, /persist = true/);
  assert.doesNotMatch(stagingConfig, /KNOWLEDGE_ADMIN_TOKEN/);
});
