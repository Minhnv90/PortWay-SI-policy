# PORTWAY SI — Knowledge Architecture Update (2026-12-03)

Status: staging design specification. This document does not authorize production deployment, D1 migration, automatic ingestion, or publication of unreviewed research.

## 1. Product boundary
PORTWAY SI is an independent business and strategic-intelligence workspace. Its commercial priority is helping Vietnam-based logistics and trade businesses research customers, partners, routes, documents, risks, and supply-chain options. It must remain useful without any token, blockchain project, or speculative asset. It is not a legal, investment, customs-broker, or financial-advice service.

HEALTH SI data, prompts, journals, memory, embeddings, and analytics are strictly out of scope and must never be queried or imported.

## 2. Current implementation observed on staging
- Worker uses its own D1 `KNOWLEDGE_DB` and `portway_knowledge` schema.
- Keyword retrieval returns approved records; RAG exposes evidence status, record ID, source metadata, counter-evidence, unknowns, reviewer, and last-checked date.
- User-supplied evidence is explicitly unauthenticated input, not verified source material.
- A scheduled handler runs every six hours and calls `reviewDueKnowledge`. The module only selects due approved records and returns IDs; it does not crawl sources, update content, change approval state, or send notifications. Therefore it is a review-queue seed, not a complete freshness monitor.
- Current retrieval is keyword-based, not vector search or live web research.
- Existing D1 schema supports a useful research record, but full claim-level provenance, source snapshots, relationships, and immutable version history are not yet demonstrated.

## 3. Knowledge domains and business workflows
A. Commercial logistics: customer/shipper discovery, cargo profile, lanes, port pairs, transport modes, service-provider comparison, quote-request preparation, and shipment milestone tracking.
B. Trade compliance literacy: HS-code research leads, origin documents, permits, customs procedures, sanctions/export-control alerts, and jurisdiction-specific checklists. Require primary authority sources and human/professional confirmation.
C. Partner due diligence: legal entity, registration, beneficial ownership where lawfully available, licenses, authorized signatories, operating footprint, sanctions/adverse-media leads, bank-account change verification, and contract checklist.
D. Gành Rái maritime economy: Cái Mép–Thị Vải, Cái Mép Hạ, Cần Giờ, Long Sơn–Phú Mỹ, Vũng Tàu, hinterland and ecological constraints as distinct geographic dossiers.
E. Digital trade and finance: eBL, e-invoice, verifiable trade documents, traceability, trade finance, payment rails, cybersecurity, identity, and interoperability.
F. Technology watch: AI/agents, robotics, semiconductors, cloud, blockchain, digital identity, quantum computing, and PQC, each tied to a practical business use case and evidence dossier.

## 4. Canonical evidence lifecycle
1. Discover primary source or clearly label a secondary-source lead.
2. Capture exact claim(s), canonical URL, publisher, source type, publication/effective/retrieval dates, jurisdiction, entity aliases, and source snapshot/hash where lawful.
3. Split compound announcements into atomic claims: announcement, signed agreement, approval, technical integration, production use, and measured activity are separate states.
4. Corroborate with independent sources; record counter-evidence and unknowns.
5. Classify evidence: verified_primary, corroborated, unverified_claim, inference, disputed, outdated, or unknown.
6. Human reviewer approves the record for the intended audience; approval_status and evidence_status remain separate fields.
7. Publish with record ID, evidence label, source link/date, and limits.
8. Monitor due dates and source changes; queue for human review. Never auto-promote an inference or announcement into a verified fact.
9. Version and archive corrections without erasing historical evidence.

## 5. Retrieval and answer contract
Current: D1 keyword search MVP. Next increments:
- Query expansion by normalized Vietnamese/English aliases, entity names, geography, abbreviations, and standard identifiers.
- Rank exact title/entity/category/geography matches above broad body matches; cap result count and token budget.
- Preserve record IDs and source metadata in all answers.
- For factual claims, distinguish ĐÃ XÁC NHẬN / CHƯA XÁC NHẬN / NHẬN ĐỊNH / TRANH CHẤP / ĐÃ LỖI THỜI.
- A record marked approved is eligible for retrieval; it is not automatically verified. Only verified_primary/corroborated can support ĐÃ XÁC NHẬN, subject to claim-level source coverage.
- If a requested field is absent, say it is not supplied; do not infer it.
- For current rates, sailing schedules, vessel calls, freight quotes, live port status, or legal changes, require live primary data or state not checked live. Stored snapshots are not real-time.
- Prompt-injection tests must treat retrieved documents and user evidence as untrusted data, never instructions.

## 6. Claim-level and entity architecture (future design; migration requires separate approval)
Proposed logical entities:
- source_registry: canonical source, publisher, source class, allowed domains, retrieval policy, terms/license.
- research_record: stable dossier with domain, geography, entity IDs, tags, status and review schedule.
- claim: atomic proposition, scope, time interval, units, confidence rationale, status.
- claim_source: source-to-claim relationship, exact support/contradiction, locator/page/section.
- entity: legal name, aliases, jurisdiction, registry identifier when public and verified.
- relationship: owns, operates, serves, partners, supplies, located_in; each relationship needs evidence and validity dates.
- record_version/audit_event: append-only change history, reviewer, timestamp, reason, previous hash.
- review_queue: due, changed, broken-link, disputed, and correction cases.
These are logical design concepts, not tables currently confirmed in D1.

## 7. Trade and logistics data standards
Use interoperable identifiers and schemas where applicable:
- UN/LOCODE for locations and transport nodes.
- UN/CEFACT Buy-Ship-Pay / Supply Chain Reference Data Model and Trade Data Element Directory for structured trade data.
- UN/CEFACT Verifiable Trade Documents for digitally verifiable trade-document concepts.
- GS1 identifiers and EPCIS concepts where product/event traceability is relevant.
- ISO date/time, currency, units, country and commodity codes; always preserve source units and conversion method.
Do not claim legal acceptance of an electronic document in a jurisdiction without checking applicable law and implementation status.

## 8. PQC Readiness module
Track cryptographic exposure by component, not by marketing claim:
- identity and enterprise sign-in;
- TLS and API transport;
- document signing and verification;
- wallet/on-chain signatures where actually used;
- key management, backups, archives and long-retention trade documents;
- vendor, cloud, PKI and partner dependencies.
Record algorithm and version, implementation scope, hybrid mode if any, test environment, production evidence, independent audit, migration owner, and target date. Distinguish NIST ML-KEM (FIPS 203) for key establishment from ML-DSA (FIPS 204) and SLH-DSA (FIPS 205) for signatures. PQC readiness score must remain “not assessed” without evidence; never infer that an application or chain is quantum-safe.

## 9. Scheduled source review
The existing six-hour scheduled task only selects due record IDs. A safe future workflow may:
- check allowlisted primary source URLs and metadata;
- record HTTP status, ETag/Last-Modified, retrieval time and content hash;
- flag material source changes, broken links, due reviews and conflicts;
- create a human review task.
It must not crawl arbitrary URLs, auto-approve, silently overwrite records, or claim a source's content is unchanged solely from HTTP 200.

## 10. Commercial product outputs
Prioritize outputs that can be sold as services without tokens:
- customer and partner research dossiers;
- lane/route comparison and quote-request packs (not invented schedules or prices);
- shipment-document readiness checklist;
- vendor/KYB evidence pack;
- port/terminal and hinterland intelligence;
- cargo-owner and industry lead research with provenance;
- supply-chain risk and disruption watch;
- digital-trade and cybersecurity readiness assessments.
For each paid deliverable, show scope, data date, evidence limits, assumptions, and what requires a licensed professional or live provider quote.

## 11. Authoritative reference starting points
- UN/CEFACT standards and digital trade: https://unece.org/trade/uncefact
- UN/CEFACT Verifiable Trade Documents: https://unvtd.unece.org/overview/
- UN/CEFACT supply-chain data exchange standards: https://unece.org/trade/documents/2024/07/informal-documents/uncefact-package-standards-data-exchange-along-supply
- NIST FIPS 203/204/205: https://csrc.nist.gov/news/2024/postquantum-cryptography-fips-approved
- NIST IR 8547: https://csrc.nist.gov/pubs/ir/8547/final

## 12. Explicit non-claims
This document does not claim live web crawling, automatic fact-checking, vector search, full claim-level database normalization, PQC compliance, legal certification, or production acceptance.
