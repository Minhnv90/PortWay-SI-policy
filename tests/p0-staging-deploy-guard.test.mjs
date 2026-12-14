import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("PORTWAY staging deploy is manual-only and pinned to the isolated staging resources", () => {
  const workflow = readFileSync(new URL("../.github/workflows/deploy-portway-staging.yml", import.meta.url), "utf8");
  const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s*push:/m);
  assert.match(workflow, /environment: staging/);
  assert.match(workflow, /wranglerVersion: "4\.173\.1"/);
  assert.ok(workflow.includes('AI_MODEL = "@cf/google/gemma-4-26b-a4b-it"'));
  assert.ok(workflow.includes('crons = ["0 */6 * * *"]'));
  assert.ok(workflow.includes('compatibility_date = "2026-11-21"'));
  assert.match(workflow, /deploy --config wrangler\.toml/);
  assert.doesNotMatch(workflow, /d1 migrations apply|d1 execute/);
  assert.match(config, /^name = "portway-si-staging"$/m);
  assert.match(config, /^database_name = "portway-si-staging"$/m);
  assert.match(config, /^database_id = "63a484b4-ab0f-4f9f-a299-78fca28f6755"$/m);
  assert.match(config, /^id = "6b09f0ac73b5454b8940b0b11ec5603f"$/m);
});

test("PORTWAY live staging smoke fails closed and requires complete readiness", () => {
  const workflow = readFileSync(new URL("../.github/workflows/si-live-staging-smoke.yml", import.meta.url), "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:/);
  assert.match(workflow, /si-live-staging-smoke.yml/);
  assert.match(workflow, /set -euo pipefail/);
  assert.match(workflow, /\.ready == true/);
  assert.match(workflow, /\.d1_crm_rfq_schema_ready == true/);
  assert.match(workflow, /\.memory_kv_readable == true/);
  assert.match(workflow, /Authenticated inference is NOT TESTED/);
});

test("PORTWAY Cloudflare account audit uses read-only token and read-only commands", () => {
  const workflow = readFileSync(new URL("../.github/workflows/cloudflare-readonly-audit.yml", import.meta.url), "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:/);
  assert.match(workflow, /cloudflare-readonly-audit.yml/);
  assert.match(workflow, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_READONLY_API_TOKEN \}\}/);
  assert.match(workflow, /d1 list --json/);
  assert.match(workflow, /d1 info portway-si-staging/);
  assert.match(workflow, /kv namespace list/);
  assert.match(workflow, /d1 migrations list portway-si-staging --remote/);
  assert.match(workflow, /deployments list --name portway-si-staging/);
  assert.doesNotMatch(workflow, /^\s*npx .*wrangler (deploy|d1 migrations apply|d1 execute|kv key put|kv key delete)/m);
});
