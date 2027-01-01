import test from "node:test";
import assert from "node:assert/strict";
import { evaluateTrustRequest, runTrustConnectMockSuite } from "../trust-connect.mjs";

const now = Date.parse("2026-12-18T00:00:00.000Z");
const valid = {
  consent: true, apiStatus: "ok", representativeAuthorized: true,
  authorizationExpiresAt: "2026-12-19T00:00:00.000Z", signatureValid: true, now
};

test("fails closed without consent", () => {
  assert.equal(evaluateTrustRequest({ ...valid, consent: false }).code, "CONSENT_REQUIRED");
});
test("fails closed when provider is unavailable", () => {
  assert.equal(evaluateTrustRequest({ ...valid, apiStatus: "timeout" }).code, "PROVIDER_UNAVAILABLE");
});
test("rejects unauthorized representative", () => {
  assert.equal(evaluateTrustRequest({ ...valid, representativeAuthorized: false }).code, "REPRESENTATIVE_NOT_AUTHORIZED");
});
test("rejects expired or missing authorization", () => {
  assert.equal(evaluateTrustRequest({ ...valid, authorizationExpiresAt: "2026-12-17T00:00:00.000Z" }).code, "AUTHORIZATION_EXPIRED");
  assert.equal(evaluateTrustRequest({ ...valid, authorizationExpiresAt: "" }).code, "AUTHORIZATION_EXPIRED");
});
test("does not accept an unverified signature", () => {
  assert.equal(evaluateTrustRequest({ ...valid, signatureValid: false }).code, "SIGNATURE_NOT_VERIFIED");
});
test("marks successful path as mock only", () => {
  assert.equal(evaluateTrustRequest(valid).code, "MOCK_ONLY");
  assert.equal(evaluateTrustRequest(valid).status, "MOCK_PASS");
});
test("all six acceptance scenarios pass", () => {
  const results = runTrustConnectMockSuite(now);
  assert.equal(results.length, 6);
  assert.ok(results.every(result => result.pass));
});
