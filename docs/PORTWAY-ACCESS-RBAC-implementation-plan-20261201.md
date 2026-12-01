# PORTWAY SI — Cloudflare Access and Workspace Authorization Implementation Plan

Date: 2026-12-01
Target branch: staging/si-handover
Status: implementation specification; not deployed and not a claim that Access is configured.

## 1. Current verified baseline

- The staging Worker imports Pi identity verification and exposes `/api/pi/verify`.
- `/api/memory` currently requires a verified Pi identity.
- `/api/knowledge/search` is a public-knowledge search route and returns only approved records.
- `/api/admin/knowledge/upsert` uses a separate admin bearer token and prevents direct approval.
- `/api/mcp` delegates to a separately authenticated read-only MCP module.
- `wrangler.staging.toml` currently has no Access team domain or Access audience variables.
- The commercial workspace migration exists but has not been applied.
- No commercial CRM routes are implemented in the inspected Worker.

## 2. Required Cloudflare Access configuration

Create a staging-only Access application for the staging hostname. Configure Email OTP as the default login method and an explicit allow policy for the owner's approved email identities. Do not create a public bypass policy.

Required Worker secrets/vars:
- `CF_ACCESS_TEAM_DOMAIN`: canonical team hostname, e.g. `<team>.cloudflareaccess.com` (no scheme or path).
- `CF_ACCESS_AUD`: exact audience tag for this Access application.

Do not commit secrets, JWTs, private keys, or allowlists containing personal email addresses to Git.

## 3. JWT verification contract

Implement a dedicated module (proposed `modules/cloudflare-access.mjs`) that:
1. Reads only `Cf-Access-Jwt-Assertion`; never accepts a browser-supplied identity header, email, subject, or workspace ID as proof.
2. Parses JWT strictly and rejects malformed/oversized tokens.
3. Requires `alg=RS256`, a known `kid`, valid signature against Cloudflare Access JWKS fetched from the configured team domain, and a bounded cache of JWKS keys.
4. Validates exact `iss`, exact configured `aud` membership, `exp`, `nbf`, and non-empty `sub`.
5. Uses a small clock-skew allowance and fails closed on network/JWKS/crypto errors.
6. Returns a normalized principal containing provider=`cloudflare_access`, subject, and verified email only if the claim is present and valid.
7. Never logs the JWT, Authorization header, full email, or customer payload.

Do not decode JWT payload and treat it as verified. Signature verification is mandatory.

## 4. Identity and workspace resolution

- Resolve workspace membership server-side from the verified provider + subject pair.
- Never accept a workspace ID from request JSON/query/path as authorization.
- A principal may belong to multiple workspaces; require an explicit selected workspace identifier only as a selector, then verify active membership in D1 before every operation.
- Create a workspace only through an owner-authorized onboarding action, with owner subject taken from the verified principal.
- Use composite tenant keys and tenant-scoped SQL predicates for every read/write.
- Deny by default if membership is missing, suspended, revoked, or role insufficient.

## 5. Role matrix

| Capability | owner | admin | analyst | sales | viewer |
|---|---:|---:|---:|---:|---:|
| Read workspace data | yes | yes | yes | yes | yes |
| Manage members/roles | yes | yes | no | no | no |
| Create/update organizations | yes | yes | yes | yes | no |
| Manage leads/pipeline | yes | yes | yes | yes | no |
| Create route studies | yes | yes | yes | yes | no |
| Export reports | yes | yes | yes | yes | policy-controlled |
| Delete workspace / transfer owner | yes | no | no | no | no |

Role checks must be enforced in Worker handlers, not only hidden in the UI.

## 6. Route access policy

- Public: `/`, `/api/status`, approved public knowledge search (rate-limited).
- Cloudflare Access required: all future `/api/workspace/*`, `/api/leads/*`, `/api/partners/*`, `/api/routes/*`, `/api/rfq/*`, `/api/shipments/*`.
- Existing Pi-only Memory remains explicitly Pi-identity scoped until a separate migration decision is approved; do not silently mix Pi UID and Access subject namespaces.
- Existing MCP and admin endpoints retain their own auth contracts until separately reviewed. Do not assume Cloudflare Access alone replaces service-to-service bearer auth.

## 7. Mandatory negative security tests

1. Missing Access JWT -> 401.
2. Malformed JWT, wrong algorithm, unknown kid, bad signature -> 401.
3. Wrong issuer, wrong audience, expired or not-yet-valid token -> 401.
4. JWKS fetch failure or malformed JWKS -> fail closed (503/401 policy documented; never allow).
5. Browser-supplied `X-User`, `X-Email`, `X-Workspace-Id` cannot impersonate a principal or change tenant.
6. User A cannot read, modify, export, or delete User B's workspace records by guessing IDs.
7. Suspended/revoked member is denied immediately.
8. Viewer cannot write; sales cannot manage membership; analyst cannot manage roles.
9. Cross-tenant foreign-key attempts fail.
10. Public RAG never retrieves private CRM, shipment, quote, invoice, or contact data.
11. Pi Login cannot bypass the Access requirement for enterprise routes.
12. CORS allowlisting is not treated as authentication.

## 8. Safe implementation sequence

1. Configure Access application and Email OTP in Cloudflare dashboard (owner action).
2. Add JWT verifier module and unit tests.
3. Add principal/workspace membership resolver and role middleware.
4. Add protected test endpoint only; verify positive and negative cases in staging.
5. Review and apply `0002_commercial_workspace.sql` to staging D1 only after SQL validation and tenant-isolation review.
6. Add minimal workspace onboarding and organization/lead CRUD routes.
7. Add UI only after API authorization passes.
8. Re-run CI and staging smoke tests. No main merge or production deployment without explicit owner approval.

## 9. Acceptance gate

This phase is complete only when the Access dashboard configuration is confirmed, valid JWTs are accepted, invalid JWTs are rejected, membership is resolved from D1, role checks pass, cross-tenant tests pass, and no private data enters public RAG. A committed specification alone does not satisfy this gate.
