# PORTWAY SI staging acceptance gap audit — 2026-12-03

## Scope
Read-only review of `staging/si-handover`, plus isolated unit-test additions. No production deployment, main-branch merge, D1 mutation, Cloudflare namespace creation, or secret access.

## Verified implementation
- Staging Worker is named `portway-si-staging`.
- Dedicated D1 binding is `KNOWLEDGE_DB` → `portway-si-staging`.
- Cron trigger is configured as `0 */6 * * *` (every six hours, UTC).
- `scheduled()` invokes `reviewDueKnowledge()`; the query is read-only, bounded to 20, approved HTTPS records with non-empty bodies, and selects due records only.
- The scheduled handler logs the review queue IDs. It does not crawl sources, change record status, rewrite evidence, or send notifications.
- RAG filters approved records and returns source provenance, evidence status, counter-evidence, unknowns, reviewer, and last-check metadata.
- MCP exposes only `search_knowledge` with a read-only annotation and requires `MCP_READ_TOKEN`.
- Preference Memory module supports read/save/delete, explicit consent for read/save, verified UID scoping, allowlisted presentation preferences, and 30-day TTL.
- The `/api/memory` route requires successful Pi identity verification and fails closed when KV is unavailable.

## Confirmed blocker
The current `wrangler.toml` has no `[[kv_namespaces]]` binding for `MEMORY_KV`. Therefore, the Memory API is implemented but cannot operate on the configured staging Worker until a dedicated staging KV namespace is created and its ID is bound. Do not reuse a production or HEALTH SI namespace.

## Changes in this audit
- Added `tests/p0-memory.test.mjs` covering missing consent, missing UID, allowlist validation, per-user isolation, 30-day expiry, deletion, and fail-closed behavior without KV.
- Existing P0 regression workflow automatically includes `tests/p0-memory.test.mjs` through `tests/p0-*.test.mjs`.
- GitHub Actions P0 regression for commit `5f2f90f6983b93d4dd9e7d3528756cf07090d962` completed successfully. Policy-pack checks also completed successfully.

## Remaining acceptance gaps
1. Create a dedicated staging KV namespace in Cloudflare and bind it as `MEMORY_KV` in the staging Worker only.
2. After binding, run authenticated diagnostics and test Memory read/save/read/delete with a test Pi identity; verify deletion and user isolation.
3. Confirm staging Worker hostname and `GET /api/status` from Cloudflare; public web fetch in this audit could not retrieve either staging status endpoint.
4. Confirm D1 migration for workspace tables before enabling enterprise workspace onboarding; current route deliberately returns 503 when migration/tables are unavailable.
5. Cron is a six-hour read-only review-queue logger, not a complete freshness service. A durable review queue, owner notification, source re-fetch, or automated content refresh is not implemented and must not be implied.
6. Run authenticated staging smoke tests for RAG, MCP read-only, Cloudflare Access workspace identity, trade evidence tenant isolation, and AI inference.

## Safety boundary
Do not merge to `main`, deploy production, bind an unverified KV namespace, create or mutate D1 records, or enable cross-app storage sharing as part of this audit.
