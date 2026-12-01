# PORTWAY SI — Architecture Decision Record: Business Access and Logistics Corridor

Date: 2026-12-01
Status: ACCEPTED PRODUCT DECISION; implementation pending
Scope: staging branch only. This document does not configure Cloudflare Access, deploy a Worker, apply D1 migrations, or enable production access.

## 1. Product identity

PORTWAY SI is **Independent Logistics Business Intelligence** for Vietnam, initially focused on the Can Gio – Cai Mep – Thi Vai – Phu My – Vung Tau logistics corridor. It supports practical business workflows and earns revenue from enterprise services, not token appreciation or token-gated access.

## 2. Authentication decision

- **Default enterprise sign-in:** Cloudflare Access with Email One-Time PIN (Email OTP).
- **Optional additional sign-in:** Pi Login. Pi Login is never mandatory and must not be the only way to access a business workspace.
- **No token or wallet prerequisite:** customers are not required to own Pi, ITLG, SDA, any blockchain wallet, or any token.
- Authentication identity must be mapped server-side to an authorized workspace membership and role. A client-supplied workspace ID is never proof of membership.
- Workspace roles: owner, admin, analyst, sales, viewer. Authorization must be enforced on every workspace-scoped API and object lookup.
- Do not trust an email address or identity assertion supplied by the browser. Verify Cloudflare Access identity assertions at the Worker boundary using the supported Access JWT validation flow and configured team/audience values. Do not hard-code secrets or bypass JWT verification.
- Pi identity, when voluntarily connected, is a linked identity attribute only; it must not silently replace or elevate the enterprise identity.
- Access onboarding, domain/team configuration, allowed email policy, session duration, recovery, revocation and owner/admin invitation policy must be configured and tested in Cloudflare Access before production use.

## 3. Workspace and data isolation

- Every business record is scoped to a workspace resolved from the verified identity and membership table.
- Never accept workspace ownership or role from request JSON as an authorization decision.
- Enforce tenant isolation for reads, writes, updates, exports, deletes, search, file access, route studies, lead records and audit events.
- Public source knowledge and private customer workspace data are separate stores and separate retrieval paths.
- Customer shipment documents, contact lists, rates, invoices, quotes and operational metrics must never enter public RAG.
- Private workspace retrieval must be tenant-filtered before content is passed to an AI model. Do not rely on prompt instructions as a security boundary.
- Record audit events for membership changes, data export/deletion, lead contact status, quote changes and sensitive record access.
- Provide retention, export and deletion controls appropriate to customer agreements and applicable law.

## 4. Geographic and commercial scope

The first research and service corridor is:

**Cần Giờ → Cái Mép → Thị Vải → Phú Mỹ → Vũng Tàu**

Cần Giờ is a first-class corridor node, not a peripheral location. The research model covers:
- Seaports, terminals, planned port projects and port services.
- Hinterland connections and industrial zones.
- Inland waterways, river corridors, barge services and transfer points.
- Warehouses, depots, ICDs, empty-container yards and cold-chain facilities.
- Trucking, forwarding, customs-support, marine services and multimodal providers.
- Industrial cargo origins, distribution markets, demand signals and supplier opportunities.

Model corridor relationships as evidence-backed route legs and transfer nodes, not as a claim that a continuous scheduled service exists. Distinguish operating assets, approved/planned projects, proposals and unverified market hypotheses.

## 5. Cần Giờ evidence rules

The supplied research notes describe:
- A reported 14 April 2026 city approval of the VIMC – Saigon Port – TIL consortium as investor for the international transshipment port project; planning area around 571 ha and design capacity targets of 4.8 million TEU in 2030 and 16.9 million TEU in 2047.
- A 6 November 2026 VIMC proposal to upgrade the Cai Mep–Thi Vai channel to -18.5 m. This is a proposal, not completed dredging or current navigable depth.
- November 2026 planning material describing a western waterway logistics corridor linking Tay Ninh – Ho Chi Minh City – Cai Mep/Thi Vai – Can Gio and complementary port systems.

These details are **pending source-level verification in this repository**. Do not promote them to approved/verified RAG until the exact primary source documents, publication dates, decision scope and current status have been inspected and recorded. In particular:
- Investor approval does not mean the Can Gio port is commercially operating.
- Design capacity is not actual throughput.
- A channel-upgrade proposal is not an approved or completed channel condition.
- A planning corridor is not proof of current navigability, scheduled barge services or available capacity.

Each record must carry source URL, issuing body, publication date, retrieval/check date, geography, project stage, evidence status, limitations and reviewer. Keep new records as `needs_review` with RAG disabled until the controlled human review process approves them.

## 6. Revenue workflows

1. Lead Finder: discover and qualify target organizations using public business data; score service fit, not trustworthiness.
2. Partner Screening: compare documented capabilities, licenses where applicable, insurance, equipment, references and unresolved questions.
3. Route Intelligence: compare road, inland waterway, sea, rail and multimodal route legs; distinguish quoted, estimated and unknown price/time.
4. RFQ Builder: produce structured requests for quote with cargo, equipment, dates, hand-offs, service scope and missing inputs.
5. Supply-chain Optimizer: analyze customer-provided costs, dwell, waiting, inventory and service KPIs; disclose assumptions and data gaps.
6. Corridor Market Watch: track ports, industrial zones, projects, public tenders and supplier opportunities with as-of dates and evidence trails.

The first measurable business outcome is a real customer lead, a customer-approved RFQ/quotation workflow and eventually a service contract—not token ownership or on-chain activity.

## 7. Implementation gates (staging only)

Before enabling enterprise workspace data:
1. Configure Cloudflare Access Email OTP and verify JWT validation at the Worker boundary.
2. Implement server-side identity-to-workspace membership resolution.
3. Implement RBAC and tenant-scoped repository/query helpers.
4. Add negative tests for forged identity, missing/invalid/expired JWT, unknown workspace, cross-tenant IDOR, role escalation, export leakage and private-data retrieval leakage.
5. Verify optional Pi Login does not bypass enterprise access policy.
6. Apply `0002_commercial_workspace.sql` to staging only after migration syntax, schema compatibility, rollback and isolation tests pass.
7. Keep customer-private data outside public RAG and use tenant-filtered retrieval only after security review.
8. Run staging smoke, security regression, P0 regression, frontend and OpenNext builds. Do not merge main or deploy production without explicit owner approval.

## 8. Current implementation status

This ADR records product decisions only. At the time of writing:
- Cloudflare Access Email OTP configuration: not yet verified.
- Worker JWT validation and workspace RBAC: not yet implemented/verified.
- Commercial CRM APIs/UI: not yet implemented.
- Commercial workspace migration: present in staging repository but not applied.
- Private customer data path: must remain disabled until tenant isolation is accepted.
- Pi Login: optional integration, not a prerequisite.

## 9. Non-goals

- Token-gated enterprise access.
- Requiring a Pi, ITLG, SDA or other wallet/token balance.
- Treating planned port capacity as operational capacity.
- Inventing live route availability, schedules, rates, transit times or provider capabilities.
- Putting private customer data into public knowledge/RAG.
