# PORTWAY SI Commercial Readiness Audit
Date: 2026-12-01 (Asia/Ho_Chi_Minh)
Branch reviewed: staging/si-handover
Scope: source review only; no production deploy, D1 migration, or live customer outreach.

## Executive result
The staging branch already contains a commercial direction and a draft workspace schema. It is not yet a live customer-acquisition or logistics-optimization system. The gap is implementation and verified data, not another strategy document.

## Confirmed in source
- `frontend/components/portway/b2b-workflow.tsx` is mounted in ChatApp. It is a local B2B criteria coach and editable introduction draft. It explicitly says it does not search or verify real partners; it makes no API calls, saves no CRM records and sends no messages.
- `frontend/components/portway/sample-quote-comparison.tsx` is explicitly a fictional example, not a real quote.
- `worker.js` contains research-assist, knowledge search/upsert, MCP read-only, Pi verification and preference memory routes. It does not currently expose workspace, lead, partner-review, route-study, RFQ or quote APIs.
- `migrations/0002_commercial_workspace.sql` defines nine staging tables: workspaces, members, organizations, lead opportunities, partner reviews, route studies, route options, shipment batches and shipment metrics.
- The migration itself says not to apply until tenant authentication and isolation tests are merged.
- The migration currently has no RFQ/quote tables and no activity/audit log table.
- Existing research packets include seven commercial source records, four HLA lead seeds and four CAMIL project records. They are all draft/needs_review with RAG disabled. The four HLA leads are mainly ports/logistics service providers, not verified shipper customers.
- The current knowledge engine remains keyword retrieval, not live web discovery or automatic verification.

## Blockers before this can be sold as software
1. Authentication and tenant isolation: define non-token business login, workspace ownership, membership, roles and server-side authorization on every record query and mutation.
2. API layer: implement workspace/org/lead/partner/route/quote endpoints. Never trust workspace_id supplied by the browser without deriving and checking membership server-side.
3. Commercial records: add RFQ, quote, quote-line/cost-item, activity log, source/evidence and opt-out fields. Preserve tenant isolation and customer-data separation from public RAG.
4. Lead Finder: search/import only lawful public organization data; resolve legal entities; show fit-score components, source, checked date, unknowns and next action. Do not infer buying intent from production scale.
5. Partner Finder: distinguish public directory listing, legal identity, licence scope, actual capability, insurance and direct confirmation.
6. Route Planner: model each transport leg, transfer, terminal hand-off, source date, quoted/estimated/unknown cost and time, inclusions/exclusions, validity and risk. Missing values must never become zero.
7. Supply-chain optimizer: calculate from customer-authorized invoices/shipment data only; show formula, units, baseline, variance and assumptions.
8. Human approval: no outbound email, RFQ, booking, referral, contract or payment without explicit owner action.
9. Tests: tenant A cannot read/write tenant B; role matrix; revoked member; missing identity; opt-out; expired quote; currency/unit normalization; unknown cost; prompt injection in imported records; export/delete/retention.

## Data-quality finding
The current HLA seed list is useful for partner mapping, but does not yet answer “which factories/exporters need logistics services?” Add a separate shipper/BCO prospect pack using official company reports and public industrial-park sources. Every prospect remains a hypothesis until its current entity status, logistics need and public business contact channel are checked. Never label a prospect as a customer.

## Recommended pilot: CAMIL
CAMIL's public company page describes an integrated chain around seaport, ICD, river port, logistics center and cross-border logistics. This makes CAMIL a plausible first interview/pilot prospect for a paid customer-discovery and business-development service, not a confirmed customer or partner.
Offer a tightly scoped, human-delivered pilot:
- 10–15 source-backed shipper/BCO target accounts in one cargo segment;
- 3–5 independently checked trucking/barge/warehouse/depot partner candidates;
- two route/RFQ packs with cost components and unknowns clearly separated;
- one 30-day opportunity and follow-up report.
Before quoting, agree scope, geography, cargo segment, data access, success criteria and fee. Do not promise introductions, freight capacity, new contracts or savings.

## Safe implementation order
P0: verify source packets; build one shipper prospect seed pack; prepare CAMIL pilot brief and RFQ template.
P1: review and test identity/tenant model; extend schema for quotes and audit events; only then consider applying migration 0002 and a follow-up migration in staging.
P2: implement protected APIs and tenant isolation tests.
P3: connect Lead Finder, Partner Finder, Route Planner and RFQ Builder to those APIs.
P4: integrate lawful, source-attributed public datasets and provider confirmations.
P5: run a human-supervised pilot; measure qualified conversations, RFQs issued with authorization, quote turnaround, and paid conversion.

## Release status
NOT READY for production commercial claims. The staging branch contains useful groundwork, but no live commercial API, approved CRM dataset, authenticated workspace flow or verified customer outcomes were established in this audit.
