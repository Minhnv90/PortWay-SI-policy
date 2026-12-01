# PORTWAY SI — Commercial Logistics Intelligence Specification
Last reviewed: 2026-12-01 (Asia/Ho_Chi_Minh)
Target branch: staging/si-handover
Status: proposal/specification; not a production release.

## Product outcome
Turn PortWay SI from a research chatbot into a human-supervised business-development workbench for Vietnamese logistics SMEs. It must create useful, auditable work products without any token, wallet, chain, or blockchain dependency.

## Four operational jobs
1. Find shippers and cargo demand: discover organizations from lawful public sources (industrial-park tenant directories, official business registries, trade-fair exhibitor lists, company websites, public tender notices, port/terminal customer information, and opt-in referrals). Store organization-level facts and public business contact channels. Do not harvest private personal data, bypass access controls, or send unsolicited bulk messages.
2. Find and qualify service partners: carriers, forwarders, trucking fleets, depots, ICDs, warehouses, customs brokers and surveyors. Verify legal entity, operating scope, licenses where applicable, service geography, equipment/capacity claims, insurance evidence, references and last-checked date. A public registry match is not a trust or solvency rating.
3. Research routes and build quote requests: represent origin, destination, cargo, HS code (only if supplied/confirmed), container/equipment, weight/volume, Incoterm, service scope, target dates and constraints. Compare feasible alternatives only when supported by current provider quotes or published schedules. Separate port-to-port from door-to-door, direct from transshipment, and sailing time from end-to-end lead time. Never invent freight rates, schedules, capacity, transit time or availability.
4. Optimize supply chains: model cost and time by leg and cost component; include first/last mile, drayage, terminal handling, documentation, customs/brokerage, storage, demurrage/detention, transshipment, inventory carrying cost and risk buffers. Mark unknown cost components instead of silently treating them as zero. Show assumptions and sensitivity ranges.

## Minimum workflow
A. Intake -> B. Opportunity/partner discovery -> C. KYB and evidence review -> D. Route options -> E. RFQ pack -> F. Human quote validation -> G. Proposal -> H. CRM follow-up -> I. Outcome and feedback.
Every stage records owner, timestamp, source, status, next action and reason for blocking.

## D1 entities to add in a later reviewed migration
- organizations: legal_name, trading_name, enterprise_id, website, sector, locations, registry_source, registry_checked_at, status, notes.
- contacts: organization_id, role_or_department, public_channel, source_url, consent_basis, checked_at. Avoid storing personal phone/email unless clearly published for business use and necessary.
- opportunities: organization_id, cargo_type, origin, destination, mode, estimated_frequency, shipment_window, requirement_summary, qualification_score, evidence_status, next_action, owner, stage.
- partner_capabilities: organization_id, service_types, corridors, equipment, facility, operating_hours, licenses_claimed, evidence_url, checked_at, limitations.
- route_options: shipment_id, legs_json, mode, ports_or_nodes, published_schedule_source, quote_source, quoted_at, valid_until, cost_items_json, transit_days_min, transit_days_max, confidence, unknowns.
- rfqs and quotes: quote_request_id, provider_id, scope, currency, amount, inclusions, exclusions, validity, source_document, received_at, verified_by.
- activity_log: actor, object_type, object_id, action, timestamp, source, before_after_summary.
Do not add private customer documents or confidential pricing to public research knowledge. Keep customer-specific data in a separately permissioned workspace.

## Lead scoring (explainable, not an AI black box)
Score 0–100 using: geographic fit (0–20), service fit (0–20), visible cargo/trade signal (0–20), repeat potential (0–15), reachable public business channel (0–10), evidence freshness/quality (0–15). Show each component and source. Do not infer shipment volumes or purchasing intent from company size alone. Mark uncontactable leads as research-only.

## Route comparison method
For each option show:
- route chain and transfer points;
- transport mode per leg;
- provider/source and quote/schedule timestamp;
- end-to-end time range only if all legs have support;
- itemized known costs and explicitly missing costs;
- cargo constraints, cut-offs, customs and handling dependencies;
- risk factors (congestion, weather, transshipment, storage, border/permit);
- confidence and what must be confirmed before commitment.
Optimization objective must be user-selectable: lowest evidenced cost, shortest evidenced time, reliability, lower emissions, or balanced. Do not optimize using missing values as zero.

## Initial commercial beachhead: Vung Tau–Phu My–Cai Mep/Thi Vai
Prioritize practical SME services:
1. Trucking/haulage RFQ coordination and empty-container/depot matching.
2. Warehouse, cross-dock, stuffing/unstuffing and cargo-handling partner discovery.
3. Export/import shipment document and readiness checklist (not legal advice).
4. Port-to-factory / factory-to-port route comparison and shipment visibility coordination.
5. Partner due-diligence dossier and quote comparison.
Target customer segments: manufacturers and exporters/importers in Phu My industrial zones; steel, machinery, building materials, agricultural/fertilizer/chemical cargo where licensed handlers are required; local forwarders lacking research/BD capacity. Validate each segment with named, sourced organizations before outreach.

## Sellable service packages (initial test pricing must be set by owner after cost/time validation)
- Prospecting brief: 10–20 sourced organizations in one sector/area, evidence and public business channel.
- Partner shortlist: 3–5 providers compared against a defined shipment/service brief.
- Route & RFQ pack: shipment intake, 2–3 evidence-backed route options, standardized RFQ sent by customer or with their authorization, quote comparison.
- Monthly logistics intelligence desk: new leads, partner updates, corridor watchlist, follow-up tracker.
Do not promise savings or guaranteed customers. Charge for research, qualification, RFQ coordination and reporting; referral commissions only with disclosure and appropriate legal review.

## Evidence and privacy rules
- Keep the existing evidence labels: verified_primary/corroborated = ĐÃ XÁC NHẬN only when source supports the exact claim; inference = NHẬN ĐỊNH; all else = CHƯA XÁC NHẬN.
- Distinguish registry existence from active operations, license scope, capacity, reliability and solvency.
- Store published_at, effective_at, retrieved_at, last_checked_at, source_url, reviewer, counter_evidence and unknowns.
- A record being approved for retrieval is not proof it is true. Require human review before approval.
- Do not scrape login-gated sources, personal profiles, private contact details or copyrighted bulk datasets. Respect source terms and robots/access restrictions.
- Customer-specific documents, prices, identity data and contact history are private CRM data, not shared RAG corpus.
- All external communications require human approval; no autonomous emailing, bidding or booking.

## Implementation sequence
P0 (no new production deploy): finalize spec, source register, intake templates, RFQ template and acceptance tests.
P1: D1 schema migration for organizations/opportunities/partners/route options/quotes/activity log; keep current portway_knowledge table unchanged.
P2: Admin import + reviewer workflow with audit trail; ingestion defaults to needs_review; approval remains separate.
P3: frontend modules: Lead Finder, Partner Finder, Route Planner, RFQ Builder, CRM pipeline.
P4: connect only lawful, documented data sources; show freshness and source links.
P5: pilot with 3 real local businesses and manually validate every lead, partner and quote before claiming business outcomes.

## Acceptance tests
- Lead result includes organization, why it fits, exact source, date, public channel and next action; missing fields remain unknown.
- Partner result distinguishes legal registration, service capability, license evidence and operational references.
- Route comparison never emits an unsupported rate, schedule, transit time or available slot.
- Quote comparison normalizes currency/units and displays inclusions/exclusions/validity.
- Cost model shows missing components and sensitivity; no missing field is treated as zero.
- Every record has provenance and review history; draft/needs_review never enters AI RAG.
- No token, wallet or blockchain connection is required for any core workflow.
- No external message, RFQ, booking, payment or contract is sent without explicit human approval.

## Current repository gap confirmed during review
The current Worker already has D1 keyword search, an ingestion endpoint that blocks direct approval, a read-only MCP tool and a Cron review queue. However, it has no lead/partner/quote CRM entities, no crawler, no automatic source validation, no reviewer UI and no route-cost engine. The frontend and README describe a research MVP. This specification does not claim those missing features have been implemented.
