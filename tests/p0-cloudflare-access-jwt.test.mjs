import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { verifyCloudflareAccess } from "../modules/cloudflare-access.mjs";

const pair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const publicJwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
Object.assign(publicJwk, { kid: "jwt-test-key", alg: "RS256", use: "sig" });
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const makeToken = async ({ issuer, audience, claims = {}, header = {}, corruptSignature = false } = {}) => {
  const iss = issuer || "https://jwt-test.cloudflareaccess.com";
  const aud = audience || "jwt-test-audience";
  const h = b64({ alg: "RS256", typ: "JWT", kid: "jwt-test-key", ...header });
  const p = b64({ iss, aud, sub: "user-A", exp: now + 300, nbf: now - 5, ...claims });
  const input = h + "." + p;
  const signature = new Uint8Array(await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(input)));
  if (corruptSignature) signature[0] ^= 0xff;
  return input + "." + Buffer.from(signature).toString("base64url");
};
let domainCounter = 0;
const runVerify = async (token, { keys = [publicJwk], issuer, audience = "jwt-test-audience" } = {}) => {
  const domain = "test" + (++domainCounter) + ".cloudflareaccess.com";
  const expectedIssuer = issuer || "https://" + domain;
  const request = new Request("https://worker.example/api/workspaces", {
    headers: { "Cf-Access-Jwt-Assertion": token }
  });
  const result = await verifyCloudflareAccess(request, { ACCESS_ISSUER: expectedIssuer, ACCESS_AUD: audience }, {
    fetch: async url => {
      assert.equal(url, expectedIssuer + "/cdn-cgi/access/certs");
      return Response.json({ keys });
    }
  });
  return result;
};

test("Cloudflare Access accepts a correctly signed RS256 JWT", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer });
  const result = await runVerify(token, { issuer });
  assert.equal(result.kind, "verified");
  assert.equal(result.principal.subject, "user-A");
});

test("Cloudflare Access rejects a corrupted RSA signature", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, corruptSignature: true });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects wrong audience", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, audience: "wrong-audience" });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects wrong issuer", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer: "https://attacker.cloudflareaccess.com" });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects expired JWT", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, claims: { exp: now - 1 } });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects a JWT with nbf in the future", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, claims: { nbf: now + 120 } });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects alg none", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, header: { alg: "none" } });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects HS256", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, header: { alg: "HS256" } });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects unknown key id", async () => {
  const issuer = "https://test" + (domainCounter + 1) + ".cloudflareaccess.com";
  const token = await makeToken({ issuer, header: { kid: "unknown-key" } });
  assert.equal((await runVerify(token, { issuer })).kind, "rejected");
});

test("Cloudflare Access rejects an issuer outside the Cloudflare Access domain", async () => {
  const token = await makeToken({ issuer: "https://attacker.example" });
  assert.equal((await runVerify(token, { issuer: "https://attacker.example" })).kind, "misconfigured");
});
