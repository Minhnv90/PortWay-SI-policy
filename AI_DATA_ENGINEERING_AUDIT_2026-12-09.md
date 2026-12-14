# PORTWAY SI — AI, Data Engineering and Cloud Security Audit
**Audit date:** 2026-12-09  
**Scope:** Repository/source inspection and CI evidence. No live Cloudflare acceptance, remote D1 migration/write, secret change, merge or deployment is authorized.

## 1. Verified source state

| Area | Source evidence | Status |
|---|---|---|
| AI inference | Worker uses `env.AI.run()`; staging config declares Workers AI binding and model | Implemented in Worker source; runtime not tested |
| Main chat | Next.js `frontend/app/api/chat/route.ts` uses AI SDK Gateway/search and a fallback model | Separate from Worker D1 RAG by default |
| Worker RAG | `POST /api/research-assist` requires verified Cloudflare Access identity plus workspace and zone scope | Implemented in Worker source; end-to-end chat wiring not accepted |
| Knowledge store | Dedicated D1 `KNOWLEDGE_DB`; approved-record keyword retrieval with provenance/evidence metadata | Implemented MVP |
| Source freshness | Cron calls `reviewDueKnowledge()`, which only returns due record IDs | Read-only review queue seed; no crawler or automatic verification |
| MCP | `search_knowledge` only, read-only, Cloudflare Access + token protected | Implemented in source |
| Memory | KV preference memory is Pi-UID scoped, optional workspace/zone scoped, allowlisted and 30-day TTL | Preferences only; not authoritative business state |
| Workspace/Zone | Cloudflare Access identity and zone membership resolution | Implemented in source; live Access not tested |
| CRM/RFQ | New PR #49 ports CRM, RFQ/Quote APIs and UI with explicit zone scope | Draft PR; not merged or deployed |
| Cloud | Cloudflare Workers, D1, KV, Workers AI, Cron | Source config present; live bindings/revision not verified |
| AWS | No AWS runtime/service integration found | NOT USED |
| Python | Python is used for CI-side SQLite migration validation; no Python production service found | Validation tooling only |

## 2. Important integration findings

1. The Next.js chat path is not the same as the Worker RAG path. By default it uses the AI SDK Gateway and local curated context. The optional Worker bridge was corrected in this PR branch to target `/api/research-assist`, use a separately controlled `PORTWAY_WORKER_CHAT_ORIGIN`, and forward the Cloudflare Access assertion plus `workspace_id` and `zone_key`. It fails closed if identity or scope is missing. The chat UI does not yet supply workspace/zone context, so keep this bridge disabled until that UX and authenticated end-to-end flow are implemented and tested.
2. The same-origin proxy `proxyPortwayWorker` requires `PORTWAY_API_ORIGIN` and forwards the Cloudflare Access assertion. The frontend runtime value is an owner-side configuration dependency and is not verified by source CI.
3. PR #49 adds Next.js proxy routes for the CRM/RFQ endpoints. The frontend panels will not reach the backend until `PORTWAY_API_ORIGIN` points to the correct staging Worker and the browser request carries a valid Cloudflare Access assertion.
4. PR #49 is still DRAFT. Its CRM/RFQ migration is source-only; no remote D1 migration has been run.

## 3. AI, ML and data engineering

- Current AI is model inference and retrieval, not a trained PORTWAY SI ML model.
- D1 keyword search is not semantic/vector retrieval. No embedding ingestion, vector index, model training, feature store or model registry was demonstrated.
- The admin page supports manual record entry/search; a full source crawler, automatic source-change detection and end-to-end reviewer workflow are not demonstrated.
- The six-hour Cron is a read-only due-review selector, not a freshness monitor.
- Add source contracts for publisher, canonical URL, source hash/snapshot, retrieval/effective dates, jurisdiction, atomic claims, reviewer, evidence state, counter-evidence, version and correction history.
- Evaluate retrieval quality and answer quality separately: recall/precision, citation coverage, unsupported-claim rate, stale-source rate, refusal quality, latency and cost.

## 4. Security and enterprise data

- Preserve strict separation from HEALTH SI: no shared D1, KV, embeddings, prompts, user journals, analytics or private records.
- Every CRM/RFQ object must be scoped by workspace and zone. PR #49 adds composite foreign keys, zone membership checks and append-only audit events.
- Treat KV as preference/cache storage, not a transaction ledger. Cloudflare documents KV as eventually consistent; use D1 transactions for authoritative CRM/RFQ state.
- Keep MCP read-only. Any future agent write tool must have a narrow allowlist, scoped identity, explicit human approval, idempotency key, rate/cost limits and immutable audit trail.
- Add prompt-injection, data-leakage, tenant/zone bypass, output validation, supply-chain, DoS and excessive-agency regression tests.

## 5. Cloud, Python and AWS

Cloudflare is the current platform. AWS Well-Architected ML and Generative AI Lenses should be used as cloud-neutral review checklists for ownership, security, resiliency, reproducibility, observability, cost and continuous improvement—not as a reason to deploy AWS now.

Python is useful for source ingestion, data cleaning, validation, entity resolution, evaluation and batch analysis. Keep the production Worker in its current JavaScript runtime unless a concrete Python workload justifies a separate service.

## 6. Ordered implementation backlog

| Priority | Work | Acceptance evidence |
|---|---|---|
| P0 | Finish PR #49 proxy and OpenNext CI | P0 tests, 100-repeat regression, frontend and OpenNext builds all PASS on the same final SHA |
| P0 | Owner configures `PORTWAY_API_ORIGIN` and Access policy | Authenticated staging tests for workspaces, zones, CRM, RFQ and quotes |
| P0 | Apply migration 0007 only after owner approval | Ordered migration list, schema checks, zone-isolation and audit tests on staging |
| P1 | Connect main chat to approved D1 RAG with explicit workspace scope | Same-origin API contract, Access identity propagation, no cross-zone retrieval |
| P1 | Improve evidence pipeline and freshness workflow | Source snapshots, change detection, review queue, versioning and human approval |
| P1 | Add MLOps/evaluation | Prompt/model versions, golden dataset, quality/cost/latency monitoring and rollback |
| P2 | Add industrial AI/robotics and quantum/PQC intelligence as evidence-backed modules | Source registry, technical evaluation and bounded business use cases |
| P2 | Add Agent Payment/Autonomous Commerce only after identity, mandate and approval controls | Agent identity, spend limits, allowlisted merchants, payment approval, replay protection and reconciliation |

## 7. External engineering references

- NIST AI RMF 1.0: https://airc.nist.gov/airmf-resources/airmf/0-ai-rmf-1-0/
- OWASP GenAI Top 10 (2026): https://genai.owasp.org/top-10-for-llm-applications-2026/
- AWS Well-Architected Machine Learning Lens: https://docs.aws.amazon.com/wellarchitected/latest/machine-learning-lens/design-principles.html
- AWS Well-Architected Agentic AI Lens: https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentic-ai-lens.html
- Cloudflare D1 batch transactions: https://developers.cloudflare.com/d1/worker-api/d1-database/
- Cloudflare D1 migrations: https://developers.cloudflare.com/d1/reference/migrations/
- Cloudflare KV consistency: https://developers.cloudflare.com/kv/reference/faq/
- Cloudflare Workers AI: https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/

## 8. Acceptance boundary

The current PR CI validates source and local SQLite behavior only. It does not prove the frontend environment variable, Cloudflare Access identity, deployed Worker revision, live D1/KV, Cron, AI inference or authenticated CRM/RFQ workflows. No merge, production deployment, remote D1 mutation or secret change is authorized by this report.

## 9. Chat Workspace/Zone selection update (2026-12-09)

The staging frontend now loads the authenticated user's Workspace memberships and permitted active Zones through same-origin Cloudflare Access proxy routes. The chat footer lets the user select a Workspace and Zone, and normal chat requests carry `workspace_id` and `zone_key` to the server route. The optional Worker RAG bridge continues to fail closed unless the server-side `PORTWAY_WORKER_CHAT_ORIGIN` is configured, the Access assertion is present, and the selected scope is provided. No Workspace/Zone selection is persisted to browser storage.

Automated P0 tests assert the selector/proxy contract and missing-scope / missing-identity failure behavior. This does not prove the live Access session, Staging Worker origin, remote D1 membership records, or authenticated runtime path; those remain owner-controlled Staging acceptance items.
