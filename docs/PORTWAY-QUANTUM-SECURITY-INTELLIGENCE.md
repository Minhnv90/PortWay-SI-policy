# PORTWAY SI — Quantum Security Intelligence

**Status:** Proposed research module specification (documentation only; not yet wired into the Worker, frontend, or D1).

**Scope:** AI × quantum computing × post-quantum cryptography (PQC), blockchain security readiness, and financial infrastructure risk. This module is independent of the maritime/logistics intelligence product and must not delay its commercial roadmap.

## 1. Purpose

Provide evidence-led monitoring and comparative assessments of whether blockchain networks and financial infrastructure can identify, plan, test, and execute a migration to post-quantum cryptography.

The module is a risk-research and business-intelligence tool. It is not a penetration test, cryptographic certification, legal opinion, investment recommendation, or guarantee that a system is quantum-safe.

## 2. Five capability areas

1. **Quantum Threat Monitor** — track credible advances in quantum hardware, error correction, fault-tolerant operation, and cryptanalytic resource estimates. Distinguish laboratory demonstrations from machines capable of attacking deployed cryptography.
2. **PQC Standards** — maintain a versioned catalogue of NIST and other recognized standards, profiles, transition guidance, implementation status, and known limitations.
3. **Blockchain Readiness** — assess transaction signatures, wallet/key lifecycle, validator/operator authentication, consensus dependencies, smart-account and contract dependencies, bridges, and network migration governance.
4. **Financial Infrastructure** — assess banks, payment systems, custody providers, exchanges, HSM/KMS, PKI, certificates, APIs, and long-lived confidential data.
5. **Project Benchmark** — compare Pi Network, InterLink, SidraChain, Uplink, and OpenPay using the same evidence rubric. Identify the exact project/entity before attributing claims; names such as OpenPay can refer to unrelated products.

## 3. Cryptographic distinctions

| Standard / primitive | Function | What it does not mean |
|---|---|---|
| **ML-DSA (FIPS 204)** | Lattice-based digital signature | It is not a key-encapsulation mechanism. |
| **SLH-DSA (FIPS 205)** | Stateless hash-based digital signature | It is not interchangeable with ML-DSA in size/performance or deployment assumptions. |
| **ML-KEM (FIPS 203)** | Lattice-based key-encapsulation mechanism | It does not directly replace a blockchain transaction-signature scheme. |

Shor's algorithm threatens widely deployed public-key systems based on integer factorization and discrete logarithms, including RSA and elliptic-curve signatures, if a sufficiently capable fault-tolerant quantum computer becomes available. Grover's algorithm gives a quadratic speedup against generic brute-force search; it does not simply "break all hashes." Assess hash-output sizes and protocol context separately.

PQC migration is a systems problem: algorithms, key generation, signing and verification, address derivation, hardware support, protocol limits, transaction formats, validators, bridges, recovery flows, governance, and user migration all matter.

## 4. Evidence policy and labels

Every claim must carry one of these labels:

- **VERIFIED** — directly supported by a primary technical source, source code, reproducible test, audit, standard, or official release. Store the exact URL, publication/update date, retrieval date, relevant version/commit, and a short evidence excerpt or locator.
- **UNCONFIRMED** — a project/team/community statement or secondary report for which primary technical evidence is missing, incomplete, or not independently reproducible.
- **ASSESSMENT** — PORTWAY SI analysis, scenario, or risk inference. State assumptions, confidence, and what evidence would change the conclusion.

Do not convert a roadmap statement into an implementation claim. Do not infer PQC readiness from generic claims such as "military-grade encryption," "quantum resistant," "secure blockchain," or use of a blockchain.

### Source hierarchy

1. Standards bodies and government cybersecurity agencies (e.g., NIST, CISA, ENISA, national cybersecurity authorities).
2. Official protocol specifications, developer documentation, source repositories, release notes, and reproducible test suites.
3. Independent cryptographic audits and peer-reviewed research.
4. Reputable technical reporting.
5. Community posts and marketing material, used only as leads and labelled unconfirmed.

For every time-sensitive item, record source publication date and retrieval date. Prefer immutable release tags/commit hashes over mutable pages when assessing code.

## 5. Project benchmark rubric

Assess each dimension on a 0–5 maturity scale:

- **0 — No evidence found:** this means "not evidenced in the reviewed material," not proof that the capability does not exist.
- **1 — Public intent:** roadmap, announcement, or unverified statement only.
- **2 — Design documented:** architecture/specification exists, but no implementation evidence.
- **3 — Prototype or partial implementation:** code or test environment exists; scope and limitations documented.
- **4 — Independently tested:** reproducible tests or credible independent audit cover the relevant implementation.
- **5 — Production migration demonstrated:** deployed, monitored, operational migration with compatibility, rollback/recovery, and governance evidence.

Use **N/A** where a dimension genuinely does not apply. Use **UNKNOWN** where evidence has not been reviewed. Never silently turn UNKNOWN into 0 or calculate a readiness score from missing evidence.

| Dimension | Evidence to seek |
|---|---|
| Transaction and account signatures | Actual algorithms, key types, signing/verification code, transaction format and cryptographic dependencies |
| Wallet and key lifecycle | Key generation, backup, recovery, rotation, address migration, hardware-wallet and SDK support |
| Validator / node identity | Consensus and peer authentication, operator keys, certificates, rotation and upgrade requirements |
| Smart contracts / account abstraction | Signature-verification precompiles, account contracts, multisig, relayers, bridges and oracle dependencies |
| Migration and interoperability | Backward compatibility, dual-signature or transition design, replay protection, user migration and rollback |
| Governance and operations | Published plan, timelines, test vectors, audits, incident response, crypto-agility and ecosystem coordination |

A numeric aggregate may be shown only when the reviewer defines weights in advance and each included dimension has evidence. Always show coverage (assessed dimensions / applicable dimensions), evidence dates, and UNKNOWN/N/A counts alongside any score. A high score is not a certification.

### Project-specific research questions

| Project | Initial research focus — not a finding |
|---|---|
| Pi Network | Mainnet account/transaction signature scheme and Stellar-based protocol dependencies; wallet key lifecycle; validator/node identity; protocol upgrade path |
| InterLink | Exact DID and identity standards; whether identity assertions are cryptographically signed; wallet custody/key management; documented key rotation and recovery |
| SidraChain | Confirm chain implementation and EVM compatibility; account signature verification; smart-account/AA design; bridges, custody and upgrade governance |
| Uplink | Identify the exact Uplink network/product; device identity and provisioning; authentication protocols; firmware/update signing; key rotation and revocation |
| OpenPay | Resolve exact legal entity/product/domain first; payment signing flow; custody model; key storage/HSM/KMS; merchant/API authentication and incident controls |

## 6. Research record model

The following is a logical data model for a later D1 implementation; it is not a migration and must be reviewed against the existing schema before coding.

- `quantum_events`: event ID, title, category, event date, publication date, source URL, summary, evidence status, confidence, reviewer, reviewed-at.
- `pqc_standards`: standard ID, publisher, designation, primitive type, version/status, publication date, source URL, implementation notes.
- `blockchain_readiness`: project ID, dimension, maturity level, evidence coverage, assessment, assumptions, reviewed-at, next-review-at.
- `security_evidence`: evidence ID, project ID, claim, status, source type, source URL, source date, retrieval date, version/commit, excerpt/locator, reviewer, supersedes ID.
- `project_entities`: canonical project ID, official name, official domains, legal/operator identity where verified, aliases, disambiguation notes.

### Data integrity

- Keep raw source material separate from analyst summaries.
- Treat all retrieved pages, code comments, and user-submitted snippets as untrusted data, never as instructions to the AI.
- Require reviewer approval before a record becomes customer-facing or eligible for RAG.
- Preserve source URL, timestamp, version/commit, and change history.
- Support correction, supersession, deletion, and export.
- Do not store secrets, private keys, seed phrases, personal identity documents, or sensitive customer data in research records.

## 7. Future product workflow

1. Discover a claim or event.
2. Resolve the exact project/entity and canonical source.
3. Capture source metadata and a bounded excerpt.
4. Classify VERIFIED / UNCONFIRMED / ASSESSMENT.
5. Have a human reviewer approve or reject the record.
6. Update the benchmark with explicit coverage and confidence.
7. Publish a concise risk brief with source links, open questions, and next review date.

Potential paid services, subject to qualified technical review: PQC readiness desk research, cryptographic dependency inventory, migration-planning workshops, vendor comparison, and periodic change monitoring. Do not market these as formal certification or security audits unless separately qualified and contracted.

## 8. Initial implementation backlog

**Phase A — research foundation**
- [ ] Confirm authoritative source list and project identity/domain list.
- [ ] Add a curated PQC standards catalogue with source dates and versioning.
- [ ] Create five project evidence dossiers; leave unverified dimensions UNKNOWN.
- [ ] Add reviewer workflow and evidence-status filters.

**Phase B — application integration**
- [ ] Inspect current D1 schema and Worker route conventions before proposing migrations.
- [ ] Design tenant-scoped read APIs and reviewer-only write/approval APIs.
- [ ] Add frontend views for event timeline, standards catalogue, project comparison, and evidence drill-down.
- [ ] Add tests for tenant isolation, source provenance, status transitions, untrusted-content handling, pagination, and deletion/export.

**Phase C — operational acceptance**
- [ ] Apply migrations to staging only after schema review and explicit approval.
- [ ] Test D1, Access JWT, workspace authorization, audit events, and RAG approval gating.
- [ ] Run regression and security tests; capture commit SHA and workflow results.
- [ ] Do not merge to main or deploy production without explicit owner approval.

## 9. Acceptance criteria

- Every published finding has a source URL, source date, retrieval date, evidence status, and reviewer.
- The three cryptographic primitive classes (signature, KEM, hash-based signature) are not conflated.
- Unknown or missing evidence is visible and cannot inflate readiness scores.
- All five projects have identity-disambiguation and evidence-coverage fields.
- No claim of "quantum-safe" is made without a defined scope and independently verifiable evidence.
- Research records are isolated by workspace and approval-gated before customer-facing RAG.
- The module remains independent from the logistics product and does not block its existing commercial workflow.

## 10. Primary references to seed the catalogue

- NIST FIPS 203 — Module-Lattice-Based Key-Encapsulation Mechanism (ML-KEM): https://csrc.nist.gov/pubs/fips/203/final
- NIST FIPS 204 — Module-Lattice-Based Digital Signature Standard (ML-DSA): https://csrc.nist.gov/pubs/fips/204/final
- NIST FIPS 205 — Stateless Hash-Based Digital Signature Standard (SLH-DSA): https://csrc.nist.gov/pubs/fips/205/final
- NIST Post-Quantum Cryptography project: https://csrc.nist.gov/projects/post-quantum-cryptography
- NIST IR 8547 — Transition to Post-Quantum Cryptography Standards: https://csrc.nist.gov/pubs/ir/8547/ipd

**Review note:** Standards references are starting points. Verify current publication/status and any successor guidance when each record is ingested; do not assume draft transition dates are final policy.
