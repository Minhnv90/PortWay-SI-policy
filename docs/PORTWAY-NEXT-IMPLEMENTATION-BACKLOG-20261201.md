# PORTWAY SI — Next Implementation Backlog (Can Gio corridor + business email access)
Date: 2026-12-01
Target: staging/si-handover
No production deployment or migration is authorized by this document.

## Decisions
- Business login default: Cloudflare Access Email OTP.
- Pi Login: optional, separate identity provider; never a prerequisite for business use.
- Initial geography: Can Gio – Cai Mep/Thi Vai – Phu My – Vung Tau, with evidenced hinterland connections.
- Core product works without wallet, token, chain, staking or on-chain payment.
- New public research records stay in draft/needs_review; do not ingest into approved RAG automatically.

## P0 — Cloudflare Access setup (owner dashboard action)
1. Create a self-hosted Access application for the commercial business portal hostname and protected commercial API path/hostname.
2. Enable one-time PIN email authentication.
3. Set invitation/allow policies appropriate to pilot users; avoid open access to customer workspaces.
4. Copy team domain and application AUD into Worker configuration as secrets/vars (never commit real values).
5. Protect direct workers.dev and preview entry points too, or explicitly reject commercial API requests that lack a valid Access identity.
6. Keep public marketing/status endpoints separate from private CRM endpoints. Check current public /api/status, Pi verification and Pi-dependent memory behavior before changing broad Access scope.
7. Test browser login and direct API/worker hostname bypass attempts.

## P1 — Worker identity and authorization
- Use Cloudflare's documented ctx.access.getIdentity() when Access directly invokes the Worker, or validate Cf-Access-Jwt-Assertion against the team's trusted JWKS, expected issuer and per-app AUD. Do not trust an email header or decoded-but-unverified JWT.
- Derive stable subject from verified identity; require email to be present and verified for email OTP account provisioning.
- Look up active workspace membership and role from D1 for every commercial API call.
- Never accept role, owner_subject, member_subject or workspace authorization from request JSON.
- Add fail-closed behavior for missing/invalid Access context on private commercial routes.
- Do not apply business Access identity to the existing Pi memory flow by accident; preserve optional Pi identity separately.

## P2 — D1 schema completion and tenant isolation
Current migrations/0002_commercial_workspace.sql contains workspace/member, organization, lead, partner review, route study/options and shipment batch/metrics tables. Before applying:
- Add RFQ, quote, quote cost-item and activity/audit-event tables.
- Add source/evidence provenance and reviewed_by/reviewed_at to customer-facing business objects.
- Add data retention, export/delete and opt-out handling.
- Check composite foreign keys and tenant scoping for every relation.
- Write adversarial cross-tenant tests for all read/write/delete endpoints.
- Confirm indexes and migration rollback/recovery strategy.
- Apply only to staging after security tests pass.

## P3 — Commercial APIs and UI
1. Workspace onboarding/invites and role management.
2. Organization import with source URL, retrieval date and review state.
3. Lead Finder with explainable fit score and no inferred buying intent.
4. Partner Finder with capability/license/insurance evidence distinctions.
5. Route Planner with legs, transfer nodes, time/cost basis (quoted/estimated/unknown), validity and constraints.
6. RFQ Builder and quote normalization, never auto-send.
7. Customer shipment-cost analysis from explicitly authorized uploads only.
8. CRM stages, next action, owner, audit history and opt-out.
9. Can Gio watchlist separate from live operating route data.

## P4 — Can Gio corridor data
- Keep the Can Gio port status APPROVED_NOT_OPERATIONAL until current official evidence confirms commissioning and service.
- Keep the VIMC -18.5m navigation-channel item PLANNED_OR_PROPOSED until approval, funding, works and official navigation notices establish actual status.
- Store the Nov 2026 HCMC waterway corridor plan as PLANNED_OR_PROPOSED; it does not establish live barge schedules.
- Prioritize current paid services around existing Cai Mep–Thi Vai and Phu My operators while monitoring Can Gio project procurement and future demand.
- Create separate maps/layers for operating facilities, construction, approved-not-operational projects and proposed corridors.

## P5 — Pilot and revenue validation
- Start with a paid research sprint, not a software subscription promise.
- CAMIL is a proposed interview/pilot target only; no partnership/customer status is implied.
- First deliverable: one shipper segment prospect list, 3–5 partner dossiers, two real route/RFQ packs based on customer-confirmed shipment details, and a 30-day follow-up report.
- Measure verified organizations, qualified interviews, authorized RFQs, returned quotes, response time and paid conversion. Do not claim savings or cargo volume without measured baseline.

## Current blockers
- Cloudflare Access application and Email OTP policy require owner dashboard setup.
- Current Worker source has no commercial workspace/lead/route/RFQ APIs.
- Existing B2BWorkflow is a local demo, not a connected CRM.
- Migration 0002 is not approved to apply and lacks quote/audit tables.
- Research seed packs are drafts and have not been imported into D1.
- No staging security test or live commercial workflow was executed during this update.