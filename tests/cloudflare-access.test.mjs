import test from "node:test";
import assert from "node:assert/strict";
import { verifyCloudflareAccess } from "../modules/cloudflare-access.mjs";

const env = {
  CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
  CF_ACCESS_AUD: "expected-audience"
};

test("fails closed when Access configuration is missing", async () => {
  const result = await verifyCloudflareAccess(new Request("https://app.example"), {});
  assert.equal(result.kind, "misconfigured");
});

test("requires the Cloudflare Access assertion header", async () => {
  const result = await verifyCloudflareAccess(new Request("https://app.example"), env);
  assert.equal(result.kind, "missing");
});

test("rejects malformed and oversized JWTs before network access", async () => {
  for (const token of ["a.b", "not-a-jwt", "x".repeat(17000)]) {
    const request = new Request("https://app.example", { headers: { "Cf-Access-Jwt-Assertion": token } });
    const result = await verifyCloudflareAccess(request, env, {
      fetch: async () => { throw new Error("must not fetch"); }
    });
    assert.ok(["missing", "rejected"].includes(result.kind));
  }
});

test("does not accept browser-supplied identity headers as proof", async () => {
  const request = new Request("https://app.example", {
    headers: { "X-User": "owner@example.com", "X-Email": "owner@example.com", "X-Workspace-Id": "victim" }
  });
  const result = await verifyCloudflareAccess(request, env);
  assert.equal(result.kind, "missing");
});
