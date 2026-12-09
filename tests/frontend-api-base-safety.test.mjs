import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("PORTWAY frontend defaults API requests to the current local origin", () => {
  assert.match(html, /<meta name="portway-api-base" content="">/);
  assert.match(html, /window\.PORTWAY_API_BASE\|\|document\.querySelector\('meta\[name="portway-api-base"\]'\)\?\.content\|\|window\.location\.origin/);
});

test("PORTWAY frontend blocks the known production Worker hostname", () => {
  assert.match(html, /PORTWAY_PRODUCTION_API_HOST="portway-si-policy\.nguyenminh2290\.workers\.dev"/);
  assert.match(html, /target\.hostname\.toLowerCase\(\)===PORTWAY_PRODUCTION_API_HOST/);
  assert.doesNotMatch(html, /fetch\(["']https:\/\/portway-si-policy\.nguyenminh2290\.workers\.dev/);
});

test("all PORTWAY backend requests pass through the guarded API fetch wrapper", () => {
  const rawFetchCalls = html.match(/\bfetch\s*\(/g) || [];
  const guardedCalls = html.match(/\bportwayApiFetch\s*\(/g) || [];
  assert.equal(rawFetchCalls.length, 1, "only the guarded wrapper may call fetch()");
  assert.equal(guardedCalls.length, 9, "eight backend call sites plus the wrapper declaration");
});
