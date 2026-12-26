import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const deploy = readFileSync(new URL("../.github/workflows/deploy-portway-staging.yml", import.meta.url), "utf8");
const smoke = readFileSync(new URL("../.github/workflows/si-live-staging-smoke.yml", import.meta.url), "utf8");

test("PORTWAY staging deploy requires an explicit release marker", () => {
  const triggerBlock = deploy.split(/^permissions:\s*$/m, 1)[0];
  assert.match(triggerBlock, /^on:\s*\n\s+push:\s*$/m);
  assert.match(triggerBlock, /- fix\/portway-zone-pi-env-guardrails-20261204/);
  assert.match(triggerBlock, /^\s+workflow_dispatch:\s*$/m);
  assert.match(deploy, /if: github\.event_name == 'workflow_dispatch' \|\| contains\(github\.event\.head_commit\.message, '\[deploy-staging\]'\)/);
  assert.doesNotMatch(deploy, /if:\s*true/);
});

test("PORTWAY deploy is pinned to isolated staging resources", () => {
  assert.match(deploy, /name = "portway-si-staging"/);
  assert.match(deploy, /database_name = "portway-si-staging"/);
  assert.match(deploy, /database_id = "63a484b4-ab0f-4f9f-a299-78fca28f6755"/);
  assert.match(deploy, /id = "6b09f0ac73b5454b8940b0b11ec5603f"/);
  assert.match(deploy, /PI_APP_NETWORK:testnet/);
  assert.doesNotMatch(deploy, /wrangler\s+d1\s+migrations\s+apply/i);
  assert.doesNotMatch(deploy, /production/i);
});

test("Pi config smoke uses the registered Pi app origin, not the preview origin", () => {
  assert.match(smoke, /pi_origin=https:\/\/portwaysix5564\.pinet\.com/);
  assert.match(smoke, /probe pi_config -H "Origin: \$pi_origin"/);
  assert.doesNotMatch(smoke, /probe pi_config -H "Origin: \$origin"/);
});

test("live smoke requires unauthenticated workspace, research, RAG and Memory to fail closed", () => {
  for (const name of ["workspace_unauth", "research_unauth", "rag_unauth", "memory_unauth"]) {
    const line = smoke.split("\n").find(value => value.includes("check " + name + "_http"));
    assert.ok(line, "missing check for " + name);
    assert.match(line, /test "\$code" = 401/);
  }
});
