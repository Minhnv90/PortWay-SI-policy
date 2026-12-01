# PORTWAY SI — Business Authentication Decision
Date: 2026-12-01
Decision: Cloudflare Access Email OTP is the default business sign-in. Pi Login is optional and never required for core workflows.

## Product rule
A business user can use PORTWAY SI with a verified email address and authorized workspace membership. No Pi wallet, blockchain account, token balance, staking, or on-chain transaction is required.

## Proposed request flow
1. Protect the web application and all commercial API routes with a Cloudflare Access self-hosted application policy using one-time PIN/email OTP.
2. Restrict access by verified email/domain and workspace invitation policy; avoid a blanket allow-all email rule for customer data.
3. At the Worker boundary, validate the Cloudflare Access JWT signature against the official Access team JWKS; validate issuer, audience, expiry and subject. Do not trust a browser-supplied email, subject, role or workspace ID.
4. Derive the authenticated subject from the verified JWT. Resolve active workspace membership and role from D1 on every request.
5. Enforce workspace scoping in every SELECT, INSERT, UPDATE and DELETE. A workspace_id from the client is only a requested target and must be checked against membership.
6. Roles: owner, admin, analyst, sales, viewer. Apply least privilege; only owner/admin can invite, change roles, export or delete workspace data.
7. Pi Login, if enabled later, is a separate optional identity provider. Link it to an existing business account only through explicit account-link confirmation and a verified session. Do not use Pi identity as an authorization bypass.
8. No secrets, JWTs, OTPs or private customer documents in logs, analytics or prompts.

## Implementation notes
- Cloudflare Access protects the origin/API at the edge; the Worker must still validate the Access assertion and enforce tenant authorization. Edge protection alone is not sufficient.
- Use the official Cloudflare Access JWT validation guidance and team JWKS endpoint; pin the expected audience per application.
- If local development bypass is required, keep it disabled in staging/production and make test identity explicit.
- Keep Pi SDK verification separate from business session authentication.

## Security acceptance tests
- Missing, malformed, expired, wrong-issuer and wrong-audience JWTs are rejected.
- Valid OTP identity without workspace membership cannot read or mutate workspace data.
- Tenant A cannot read, update, delete or infer tenant B records by changing IDs or request payloads.
- Revoked/suspended membership loses access immediately.
- Viewer cannot mutate; analyst cannot manage membership; sales cannot export restricted shipment data unless explicitly authorized.
- Pi Login absent or failing does not break email-OTP login, CRM, lead research, route studies or RFQs.
- Customer-specific shipment and quote data is isolated from public RAG and other tenants.
- All mutation endpoints record actor, action, object, workspace and timestamp in an audit log.
- No external outreach, RFQ, booking or contract is sent without human confirmation.

## Release gate
Do not deploy a commercial workspace or apply migration 0002 until the Worker authorization layer, tenant isolation tests, audit events, data export/delete and role matrix pass in staging.
