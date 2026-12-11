import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("PortWay Memory UI is opt-in, scope-bound, and exposes deletion", async () => {
  const ui = await read("../frontend/components/portway/chat-app.tsx");
  assert.match(ui, /useState\(false\).*memoryConsent|memoryConsent, setMemoryConsent\] = useState\(false\)/s);
  assert.match(ui, /action: "save", consent: true, workspace_id: workspaceId, zone_key: zoneKey/);
  assert.match(ui, /action: "delete", workspace_id: workspaceId, zone_key: zoneKey/);
  assert.match(ui, /setMemoryConsent\(false\)/);
  assert.match(ui, /reset Memory consent when workspace scope changes|\[workspaceId, zoneKey(?:, store\.setActiveId)?\]/);
  assert.match(ui, /không lưu khách hàng, báo giá hay RFQ/i);
});

test("PortWay Memory UI uses a same-origin proxy and forwards explicit consent", async () => {
  const proxy = await read("../frontend/app/api/memory/route.ts");
  const chat = await read("../frontend/app/api/chat/route.ts");
  const workerProxy = await read("../frontend/lib/portway/worker-proxy.ts");
  assert.match(proxy, /proxyPortwayWorker/);
  assert.match(chat, /memoryConsent: z\.boolean\(\)\.optional\(\)\.default\(false\)/);
  assert.match(chat, /memoryConsent: parsed\.data\.memoryConsent === true/);
  assert.match(workerProxy, /Cf-Access-Jwt-Assertion/);
  assert.match(workerProxy, /redirect: "manual"/);
});
