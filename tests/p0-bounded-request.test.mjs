import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readBoundedJson, readBoundedRequestBytes } from "../frontend/lib/portway/bounded-request.mjs";

test("bounded JSON reader parses valid JSON within byte budget", async () => {
  const request = new Request("https://example.test/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ok: true })
  });
  const result = await readBoundedJson(request, 128);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { ok: true });
});

test("bounded JSON reader rejects actual request bytes above the configured limit", async () => {
  const request = new Request("https://example.test/api/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload: "x".repeat(256) })
  });
  const result = await readBoundedJson(request, 128);
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
});

test("bounded stream reader cancels once actual bytes exceed limit", async () => {
  let cancelled = false;
  let chunks = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (chunks < 2) { controller.enqueue(new Uint8Array(80)); chunks += 1; }
    },
    cancel() { cancelled = true; }
  });
  const request = new Request("https://example.test/api/proxy", {
    method: "POST", body: stream, duplex: "half"
  });
  const result = await readBoundedRequestBytes(request, 128);
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.equal(cancelled, true);
});

test("bounded JSON reader rejects malformed UTF-8 and malformed JSON", async () => {
  const malformedJson = new Request("https://example.test/api/chat", { method: "POST", body: "{" });
  const jsonResult = await readBoundedJson(malformedJson, 128);
  assert.equal(jsonResult.ok, false);
  assert.equal(jsonResult.status, 400);

  const invalidUtf8 = new Request("https://example.test/api/chat", {
    method: "POST", body: new Uint8Array([0xc3, 0x28])
  });
  const utfResult = await readBoundedJson(invalidUtf8, 128);
  assert.equal(utfResult.ok, false);
  assert.equal(utfResult.status, 400);
});

test("chat API and same-origin Worker proxy use bounded readers rather than unbounded body buffering", () => {
  const chat = readFileSync(new URL("../frontend/app/api/chat/route.ts", import.meta.url), "utf8");
  const proxy = readFileSync(new URL("../frontend/lib/portway/worker-proxy.ts", import.meta.url), "utf8");
  assert.match(chat, /readBoundedJson\(req, 64 \* 1024\)/);
  assert.doesNotMatch(chat, /req\.json\(\)/);
  assert.match(proxy, /readBoundedRequestBytes\(request, MAX_PROXY_BODY\)/);
  assert.doesNotMatch(proxy, /request\.arrayBuffer\(\)/);
});
