# PORTWAY TRUST CONNECT — staging specification

## Scope
This increment adds a user-visible mock panel and deterministic policy checks for identity/representative/authorization/signature workflows. It is not a VNeID integration and does not call any government, identity, certificate-authority, bank, or third-party API.

## Security boundaries
- No real identity numbers, citizen data, business credentials, access tokens, or signature files are collected by this mock.
- No identity data is written to localStorage, cookies, D1, KV, logs, or analytics.
- Consent is required before any simulated verification path.
- Provider failure is fail-closed: the result is unavailable, never verified.
- Representative authorization must be explicitly true and its expiry must be in the future.
- Signature verification is represented by a test boolean only; it is not cryptographic validation.
- The only success code is MOCK_ONLY / MOCK_PASS and the UI repeats that it is not a real verification.

## Six acceptance scenarios
1. Missing consent → DENIED / CONSENT_REQUIRED.
2. Provider unavailable → UNAVAILABLE / PROVIDER_UNAVAILABLE.
3. Representative not authorized → DENIED / REPRESENTATIVE_NOT_AUTHORIZED.
4. Missing or expired authorization → DENIED / AUTHORIZATION_EXPIRED.
5. Signature not verified → REVIEW_REQUIRED / SIGNATURE_NOT_VERIFIED.
6. All simulated gates pass → MOCK_PASS / MOCK_ONLY.

## Before any real provider integration
Require all of the following:
- Written authorization, provider onboarding and current official API specification.
- Legal review of purpose, lawful basis, controller/processor roles, notice, retention and data-subject rights.
- Threat model, data-flow diagram, minimum-data contract, encryption, access controls, audit logging and incident response.
- Test credentials and a provider sandbox; no production credentials in browser code.
- Independent security review and owner approval before staging credentials or production deployment.

## Run tests
```bash
node --test tests/trust-connect.test.mjs
```

## Release boundary
This branch is staging-only. Do not merge to main or deploy production from this change without explicit owner approval after reviewing CI and the rendered staging page.
