# PORTWAY SI staging acceptance gap audit — 2026-12-03 (updated)

## Scope
Read-only review of `staging/si-handover` and the latest supplied staging configuration. No production deployment, main-branch merge, D1 mutation, or secret access.

## Verified implementation and CI
- Staging Worker is named `portway-si-staging`.
- Dedicated D1 binding is `KNOWLEDGE_DB` → `portway-si-staging`, database ID `63a484b4-ab0f-4f9f-a299-78fca28f6755`.
- Dedicated KV binding is now present in `wrangler.toml`: `MEMORY_KV` → `6b09f0ac73b5454b8940b0b11ec5603f`. This is configuration evidence only; it does not prove that the deployed Worker revision has the binding or that KV operations succeed.
- Workers AI binding is `AI`; configured model is `@cf/google/gemma-4-26b-a4b-it`.
- Cron trigger is configured as `0 */6 * * *` (every six hours, UTC).
- The scheduled handler invokes `reviewDueKnowledge()`; the query is read-only and bounded. It logs review queue IDs; it does not crawl sources, change record status, rewrite evidence, or send notifications.
- RAG filters approved records and returns source provenance, evidence status, counter-evidence, unknowns, reviewer, and last-check metadata.
- MCP exposes `search_knowledge` as read-only and requires `MCP_READ_TOKEN`.
- Preference Memory module supports read/save/delete, explicit consent for read/save, verified UID scoping, allowlisted presentation preferences, and 30-day TTL.
- The `/api/memory` route requires successful Pi identity verification and fails closed when KV is unavailable.
- CI for commit `4a7f01dfa3aa43f3765e8194cadf5a36a80a712a`: security regression, P0 regression, live staging smoke, frontend build, and OpenNext staging build all completed successfully (5/5).

## Corrected blocker status
The earlier statement that `wrangler.toml` lacked `MEMORY_KV` is stale. The current file on `staging/si-handover` contains the dedicated KV binding. Do not continue reporting “KV binding absent” as an open blocker.

## Remaining acceptance gaps
1. Confirm the deployed staging Worker hostname and deployed revision correspond to the reviewed staging commit/configuration; verify `GET /api/status`.
2. Run authenticated Memory save/read/read-after-save/delete using a test Pi identity, and verify per-UID isolation. Do not share tokens or secrets in chat.
3. Confirm D1 migrations/workspace tables before enabling enterprise workspace onboarding; the route deliberately returns 503 when migration/tables are unavailable.
4. Run authenticated staging smoke tests for RAG, MCP read-only, Cloudflare Access workspace identity, trade evidence tenant isolation, and AI inference.
5. Cron is a six-hour read-only review-queue logger, not a complete freshness service. Durable review queue, owner notification, source re-fetch, and automated content refresh are not implemented and must not be implied.

## Safety boundary
Do not merge to `main`, deploy production, mutate D1 records, change secrets, or enable cross-app storage sharing as part of this audit.
