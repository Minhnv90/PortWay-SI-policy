# PORTWAY SI — Autonomous QA & Security Handoff

- Audit date: 2026-12-09 (Asia/Ho_Chi_Minh)
- Latest QA branch head: `fad99a823db8d85befb0a84250d9dd3f6a6f383b`
- QA branch: `chore/auto-qa-hardening-2026-12-09`
- Draft PR: https://github.com/Minhnv90/PortWay-SI-policy/pull/48
- Latest QA branch commit before this report: `fad99a823db8d85befb0a84250d9dd3f6a6f383b`
- No application runtime configuration or production branch was changed. No staging/production deploy, remote D1/KV write/migration, secrets/token edit or Pi transaction.

## Automated CI evidence on latest QA branch commit

| Gate | Result | Workflow run |
|---|---:|---:|
| SI security regression incl. secret hygiene + Worker security (latest Web2 Memory code) | PASS | `48242555238` |
| P0 regression + D1 schema/tenant constraints | PASS | `48242555311` |
| SI handover package | PASS | `48242555264` |
| Frontend source/type-check/build | PASS | `48242555230` |
| OpenNext staging package/build validation (no deploy) | PASS | `48242555259` |
| SI 100-repeat regression (latest test suite) | PASS, 100/100 | `48242555400` |

**Totals: 6/6 workflow groups PASS; 100/100 offline regression iterations PASS; secret hygiene unit tests 3/3 PASS and tracked-file scan PASS.** OpenNext was package/build validation only, not a deployment.

The secret-hygiene check scans tracked working-tree files for high-confidence private-key/token/JWT/URL-credential patterns and literal credential assignments. Synthetic test fixtures are explicitly marked. It is not a provider-grade scanner, does not inspect Git history, Actions secret stores, external logs or Cloudflare secrets, and cannot prove no credential has ever leaked. If a real credential may have been committed, the owner must revoke/rotate it and inspect history/provider audit logs.

## Security review and evidence limits

- CAS expected-version and transition-ID checks are exercised by offline regressions; stale writes must conflict.
- P0 suite validates D1 schema/tenant constraints. This is not proof of live Cloudflare Access identity or every route's runtime tenant isolation.
- RAG approval must be bound to the current reviewed version; resubmission invalidates stale approval.
- Audit/replay behavior is tested for idempotency of identical authorized transition IDs and rejection of mismatched replay.
- Existing security suite covers worker origin/Pi network policy, Cloudflare Access JWT behavior, storage diagnostics read-only behavior and Memory consent/TTL/isolation using synthetic fixtures.
- Real Cloudflare bindings, scheduled Cron and live multi-tenant isolation remain outside CI evidence.

## Web2 Memory architecture update (2026-12-09)

Owner-confirmed architecture: Cloudflare Access is PORTWAY enterprise users' primary Web2 authentication. Pi, SidraChain and InterLink Labs are optional account links, not login dependencies.

- `modules/memory.mjs`: Memory identity is derived from verified `provider + subject`; scoped keys use a v3 namespace with workspace/zone isolation; unscoped keys use v1. Allowlisted preferences only; explicit consent for read/save; 30-day TTL; delete remains available.
- `worker.js`: `/api/memory` verifies Cloudflare Access and no longer requires Pi identity or Pi upstream availability. Chat context uses the verified Web2 principal and resolved workspace/zone scope, only with explicit memory consent.
- Tests updated for Web2 identity, consent, TTL, isolation and Pi-optional behavior. A legacy Worker test still expected the old Pi-keyed v2 key; CI caught it on run `48242087656`. The assertion was corrected and latest security run `48242555238` plus PR run passed.
- Existing legacy Pi-keyed v2 Memory entries are intentionally untouched; no migration, deletion or cross-account reassignment has been performed. A separate owner-approved migration plan is required if old preferences must be retained.
- The Web2 Memory change has automated regression coverage only. Live Cloudflare Access, remote KV and multi-tenant staging acceptance remain NOT VERIFIED.

## Files changed on QA branch

- `.github/workflows/si-security-review.yml` — secret hygiene + existing worker security CI gates.
- `scripts/secret-hygiene.mjs` — tracked-file high-confidence credential detector.
- `tests/secret-hygiene.test.mjs` — detector tests.
- `tests/portway-worker-security.test.mjs` — synthetic fixture annotation and Web2 Memory key assertion.
- `modules/memory.mjs`, `worker.js`, `tests/p0-memory.test.mjs`, `tests/si-security-review.test.mjs` — Web2 Memory refactor and regression coverage.
- `AUDIT_REPORT.md` — this report.

## BLOCKED — owner approval

1. Authorize staging checks and confirm exact D1 `portway-si-staging`, KV binding and Worker environment.
2. Verify Cloudflare Access reviewer identity and workspace/zone isolation using separate test tenants.
3. Execute owner-approved staging checks for stale-version CAS conflict, replay idempotency/mismatch rejection, RAG expiry/resubmission invalidation, Memory read/write/delete isolation, append-only audit and Cron.
4. Owner must independently review GitHub/Cloudflare MFA, recovery methods, collaborator permissions, Actions secrets, Cloudflare API token scope/rotation and any credential history exposure. AI did not inspect or change secret values.
5. Pi domain validation-key publication is owner-controlled and was not performed.

## Deployment procedure inventory

- The repository's staging-deployment skill explicitly requires an owner-confirmed exact command, target Worker, bindings and rollback; if unknown, status must remain PENDING.
- `scripts/build-frontend-staging.sh` invokes `wrangler deploy --dry-run --config wrangler.jsonc` for the generated OpenNext frontend package. This is dry-run validation only, not an API Worker deployment.
- The runbook documents `npx wrangler d1 execute portway-si-staging --remote --file=./migrations/0003_trade_evidence.sql`; this is a remote database mutation and was NOT run.
- No verified API Worker publish command or authorized staging release workflow was found in the inventoried workflow/script set. Exact API deploy command, target, rollback and owner authorization remain PENDING. Do not infer a command from the Worker name or Wrangler config.

## Acceptance

**LOCAL AUTOMATED CI: PASS (6/6 latest PR workflow groups; 100/100 loop; secret hygiene 3/3 + tracked-file scan PASS). REMOTE STAGING / END-TO-END ACCEPTANCE: BLOCKED.** PR #48 remains Draft and unmerged. No live Cloudflare D1/KV, Access, Memory or Cron acceptance is claimed. The Web2 Memory source change is covered by the latest security regression and 100-repeat test suite.


## Six-domain security acceptance matrix (CI evidence vs owner acceptance)

Status vocabulary: PASS = directly evidenced by the cited automated test only; NOT VERIFIED = no direct evidence for target environment; BLOCKED = owner decision/permission required. No row below certifies remote runtime.

| Domain | CI/source evidence | Staging/owner status |
|---|---|---|
| Network | Worker security regression/build only | NOT VERIFIED — inspect DNS/TLS, domain routes, webhook origin restrictions, firewall/WAF and staging separation |
| Secure coding | P0, CAS/replay and 100/100 offline regression | PASS for exercised cases only; broader runtime review NOT VERIFIED |
| Identity & authorization | Synthetic Access JWT/security fixtures and D1 tenant constraints | NOT VERIFIED — validate real Cloudflare Access reviewer identity, role and workspace/zone boundaries |
| Web security | Origin/Pi network policy and worker security CI | PASS for exercised cases only; live sessions/CORS/abuse/prompt-injection NOT VERIFIED |
| Cloud & DevSecOps | Frontend/OpenNext package, D1 schema tests, secret scan | PASS for CI scope only; real D1/KV/Secrets/backup/Cron NOT VERIFIED |
| Risk reporting | Audit report, run IDs, SHA and evidence caveats | PASS for report artifact; legal review, restore drill and incident response NOT VERIFIED |

### Owner acceptance checklist — PHASE 6

| Control | Status | Required proof |
|---|---|---|
| GitHub/Cloudflare/admin email MFA + recovery | BLOCKED | Owner demonstrates MFA enabled and recovery stored safely; never share recovery codes |
| Password ownership / no shared owner account | BLOCKED | Owner confirms private password manager and named individual accounts |
| API token least privilege / per-app separation | BLOCKED | Separate staging tokens per SI, least-privilege resource scopes, expiry/rotation; never paste token values |
| Cloudflare Secrets storage | NOT VERIFIED | Owner confirms secret names/bindings in dashboard without exposing values |
| Git history / Actions secrets / external log review | NOT VERIFIED | Separate history/provider audit scan; current scanner covers tracked working files only |
| HEALTH vs PORTWAY D1/KV/Worker/Secrets isolation | NOT VERIFIED | Dashboard evidence of distinct resource IDs, bindings and environments |
| Backup / restore | NOT VERIFIED | Owner-approved staging restore drill and recovery evidence |
| Merge / production deploy approval | BLOCKED | Explicit owner decision after all required gates pass |

Do not treat an RFQ evidence token or a KYB/KYC result as proof of legal ownership, authority or transferable rights. No real tenant/business records should be imported before authorization and privacy review.


## Registry design artifact — not implementation

- Proposed schema and governance design: `docs/PORTS_AIRPORTS_LEGAL_REGISTRY_DESIGN.md` (commit `bb5d1978e9a911a60a80a73014b49887f92d881c`).
- Covers D1-compatible illustrative tables: ports_registry, airports_registry, nearest_airports, port_legal_documents, terminal_certificates; lifecycle/trust separation; evidence provenance; fail-closed RFQ gate; acceptance tests and NOT VERIFIED decisions.
- No D1 migration, seed data, runtime handler, RFQ code or port VERIFIED record was created. UN/LOCODE placeholder is explicitly not an assigned code; verify official datasets before seeding.

## Independent review handoff

- Review target: QA branch diff against PR base `fix/portway-pr43-deploy-readiness-20261208`; inspect PR #48 and commit history, do not merge.
- Security reviewer (Claude): challenge tenant authorization on every registry/evidence reference, CAS and replay semantics, reviewer authorization, evidence-set versioning, revocation/expiry invalidation, audit immutability, conditional document applicability and secret-scan limits.
- Red-team reviewer (Grok): attempt cross-tenant document/certificate/airport IDOR, forged VERIFIED/RFQ client flags, stale approval after resubmission, expired/revoked evidence, duplicate/mismatched replay, concurrent CAS writes, prompt injection in source documents and webhook/CORS abuse.
- Evidence runs: security `48236226376`; P0/schema/tenant `48236226341`; handover `48236226386`; frontend `48236226348`; OpenNext build only `48236226390`; 100-loop `48236226353`. Secret hygiene 3/3 + tracked-file scan are included in the security run.
- External review has NOT been performed by this assistant. No Claude/Grok execution or approval is claimed.
