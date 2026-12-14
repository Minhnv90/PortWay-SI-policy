# PORTWAY SI

PORTWAY SI is an independent Vietnamese-first business and strategic-intelligence workspace focused on ports, shipping, logistics, trade, industrial assets, energy and the connected maritime economy around Gành Rái. It must remain useful without any token or speculative asset.

## Current source architecture (2026-12-09)

- **Frontend:** Next.js application under `frontend/`, plus static research and knowledge-admin pages.
- **Main chat:** `frontend/app/api/chat/route.ts` uses the AI SDK Gateway/search path by default. PR #54 adds an opt-in Worker RAG bridge that carries the verified Cloudflare Access assertion plus explicit Workspace/Zone scope; it is not accepted for live use until staging environment configuration and end-to-end checks pass.
- **Worker AI:** `worker.js` uses the Cloudflare Workers AI binding. `POST /api/research-assist` requires a verified Cloudflare Access identity and an authorized workspace + zone.
- **Knowledge/RAG:** dedicated D1 `KNOWLEDGE_DB`; approved-record keyword retrieval with evidence status, source metadata, counter-evidence and unknowns. This is not a vector database or live crawler.
- **Review Cron:** the six-hour scheduled handler only selects due records and logs/returns review IDs. It does not fetch sources, change evidence or auto-approve.
- **MCP:** read-only `search_knowledge` tool; no write or payment tools.
- **Memory:** KV stores allowlisted presentation preferences, scoped to the verified Cloudflare Access subject and Workspace/Zone, with a 30-day TTL and explicit read/save consent. This is not an authoritative CRM, RFQ, payment or transaction ledger.
- **Workspace identity:** enterprise endpoints use Cloudflare Access identity and workspace/zone membership.
- **CRM/RFQ:** zone-scoped CRM and RFQ/Quote APIs, frontend panels, same-origin proxies and migration 0007 are included in DRAFT PR #54. They remain unmerged and are not live-accepted; migration 0007 must only be applied to the verified staging D1 after owner approval.

## Frontend-to-Worker boundary

The same-origin API proxy uses `PORTWAY_API_ORIGIN` and forwards only the Cloudflare Access assertion. The frontend runtime must be configured by the project owner with the correct staging Worker origin; source CI cannot verify that environment setting.

The optional Worker branch in the main chat route is not accepted for use until workspace/zone context and Access identity are passed correctly. Do not enable it based only on a URL variable. The current Next.js chat path must not be represented as automatically using the Worker D1 RAG.

## Evidence and business safeguards

- Separate announcement, signed agreement, approval, technical integration, production use and measurable activity.
- Distinguish designed capacity from actual throughput, proposed investment from approved/disbursed capital, and token representation from enforceable ownership/redemption rights.
- User-supplied evidence is unverified until reviewed. Only approved records are eligible for retrieval; approval alone does not establish that a claim is verified.
- PORTWAY SI is not legal, investment, customs-broker or financial advice.

## Known implementation gaps

- No automated web crawler or source-change detection service.
- No vector/embedding pipeline or trained PORTWAY SI ML model.
- No full MLOps model/prompt registry, golden evaluation set, quality dashboard or model rollback workflow.
- No autonomous payment, agent-to-merchant or agent-to-agent transaction tool. MCP remains read-only.
- AWS is not used. Cloudflare is the current platform; use AWS Well-Architected as a review framework, not as a reason to add a second cloud without a measurable need.
- Python is currently used for CI-side SQLite migration validation, not as a production service.

## Source-of-truth audit

See [AI & Data Engineering Audit](./AI_DATA_ENGINEERING_AUDIT_2026-12-09.md) for file-level findings, PR #49 integration scope, external engineering standards and the ordered acceptance backlog.

## Safety boundary

No merge, Production deployment, remote D1 migration/write or secret change is authorized by this repository documentation. Owner-controlled staging authentication and Cloudflare configuration are still required for live acceptance.
