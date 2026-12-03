import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { verifyCloudflareAccess } from "../modules/cloudflare-access.mjs";

const env = {
  ACCESS_ISSUER: "https://example.cloudflareaccess.com",
  ACCESS_AUD: "expected-audience"
};
const b64 = value => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
async function signedToken(claimOverrides = {}, kid = "test-key", headerOverrides = {}) {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
    true, ["sign", "verify"]
  );
  const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
  Object.assign(jwk, { kid, alg: "RS256", use: "sig" });
  const now = 1_800_000_000;
  const header = b64({ alg: "RS256", typ: "JWT", kid, ...headerOverrides });
  const claims = b64({
    iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: "user-123",
    email: "owner@example.com", email_verified: true,
    iat: now - 30, nbf: now - 30, exp: now + 300,
    ...claimOverrides
  });
  const input = header + "." + claims;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(input));
  return { token: input + "." + Buffer.from(signature).toString("base64url"), jwk, now };
}
const requestFor = token => new Request("https://app.example", {
  headers: { "Cf-Access-Jwt-Assertion": token }
});
const jwksFetch = jwk => async url => {
  assert.equal(url, env.ACCESS_ISSUER + "/cdn-cgi/access/certs");
  return Response.json({ keys: [jwk] });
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
    const result = await verifyCloudflareAccess(requestFor(token), env, {
      fetch: async () => { throw new Error("must not fetch"); }
    });
    assert.ok(["missing", "rejected"].includes(result.kind));
  }
});

test("rejects expired JWT before fetching signing keys", async () => {
  const { token, now } = await signedToken({ exp: 1_799_999_999 });
  const result = await verifyCloudflareAccess(requestFor(token), env, {
    now: now * 1000, fetch: async () => { throw new Error("expired token must not fetch"); }
  });
  assert.equal(result.kind, "rejected");
});

test("verifies RS256 signature, issuer, audience and subject", async () => {
  const { token, jwk, now } = await signedToken();
  const result = await verifyCloudflareAccess(requestFor(token), env, {
    now: now * 1000, fetch: jwksFetch(jwk)
  });
  assert.equal(result.kind, "verified");
  assert.deepEqual(result.principal, {
    provider: "cloudflare_access", subject: "user-123",
    email: "owner@example.com", emailVerified: true
  });
});

test("rejects a valid signature with the wrong audience", async () => {
  const { token, jwk, now } = await signedToken({ aud: "wrong-audience" });
  const result = await verifyCloudflareAccess(requestFor(token), env, {
    now: now * 1000, fetch: jwksFetch(jwk)
  });
  assert.equal(result.kind, "rejected");
});

test("does not accept browser-supplied identity headers as proof", async () => {
  const request = new Request("https://app.example", {
    headers: { "X-User": "owner@example.com", "X-Email": "owner@example.com", "X-Workspace-Id": "victim" }
  });
  const result = await verifyCloudflareAccess(request, env);
  assert.equal(result.kind, "missing");
});


test("rejects wrong issuer and future nbf claims", async () => {
  const wrongIssuer = await signedToken({ iss: "https://attacker.cloudflareaccess.com" }, "wrong-issuer-key");
  const issuerResult = await verifyCloudflareAccess(requestFor(wrongIssuer.token), env, {
    now: wrongIssuer.now * 1000, fetch: jwksFetch(wrongIssuer.jwk)
  });
  assert.equal(issuerResult.kind, "rejected");

  const futureNbf = await signedToken({ nbf: 1_800_000_100 }, "future-nbf-key");
  const nbfResult = await verifyCloudflareAccess(requestFor(futureNbf.token), env, {
    now: futureNbf.now * 1000, fetch: jwksFetch(futureNbf.jwk)
  });
  assert.equal(nbfResult.kind, "rejected");
});

test("rejects unsupported JWT algorithms and unknown signing key IDs", async () => {
  const unsupportedAlg = await signedToken({}, "unsupported-alg-key", { alg: "HS256" });
  const algResult = await verifyCloudflareAccess(requestFor(unsupportedAlg.token), env, {
    now: unsupportedAlg.now * 1000,
    fetch: async () => { throw new Error("unsupported algorithm must not fetch"); }
  });
  assert.equal(algResult.kind, "rejected");

  const unknownKid = await signedToken({}, "known-jwk-key", { kid: "unknown-header-key" });
  const kidResult = await verifyCloudflareAccess(requestFor(unknownKid.token), env, {
    now: unknownKid.now * 1000, fetch: jwksFetch(unknownKid.jwk)
  });
  assert.equal(kidResult.kind, "rejected");
});

test("rejects a JWT with a tampered signature", async () => {
  const signed = await signedToken({}, "tampered-signature-key");
  const parts = signed.token.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  const result = await verifyCloudflareAccess(requestFor(parts.join(".")), env, {
    now: signed.now * 1000, fetch: jwksFetch(signed.jwk)
  });
  assert.equal(result.kind, "rejected");
});
