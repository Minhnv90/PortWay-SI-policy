import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const validator = path.join(root, "scripts/validate-digital-policy-register.mjs");
const source = path.join(root, "knowledge/drafts/vn-digital-policy-register-20261204.json");
function run(mutator) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "portway-policy-register-"));
  const fixture = path.join(dir, "register.json");
  const data = JSON.parse(fs.readFileSync(source, "utf8"));
  if (mutator) mutator(data);
  fs.writeFileSync(fixture, JSON.stringify(data));
  return spawnSync(process.execPath, [validator, fixture], { encoding: "utf8" });
}

test("register validates and remains review-only", () => {
  const result = run(null);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /7 unique policy records/);
});
test("rejects enabling RAG at register level", () => {
  const result = run(data => { data.rag_enabled = true; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /rag_enabled must remain false/);
});
test("rejects any record enabled for RAG", () => {
  const result = run(data => { data.records[0].rag_enabled = true; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /rag_enabled must remain false/);
});
test("rejects duplicate instrument record IDs", () => {
  const result = run(data => { data.records[1].id = data.records[0].id; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /duplicate record id/);
});
test("rejects government explainer promoted to legal instrument", () => {
  const result = run(data => { data.records[5].legal_status = "in_force"; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /explainer cannot be classified/);
});
test("rejects consolidated text treated as independent instrument", () => {
  const result = run(data => { data.records[1].legal_status = "in_force"; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /consolidated text must not be treated/);
});
test("rejects malformed source hash", () => {
  const result = run(data => { data.records[0].source_hash = "not-a-sha"; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /source_hash must be SHA-256/);
});
test("rejects approved status in draft dataset", () => {
  const result = run(data => { data.records[0].review_status = "approved"; });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /records must remain needs_review/);
});
