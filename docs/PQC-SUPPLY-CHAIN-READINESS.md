# PORTWAY SI — PQC Supply Chain Readiness

**Status:** Staging proposal / evidence-led assessment module. This is not a cryptographic audit, penetration test, compliance certification, or guarantee of quantum safety.

**Purpose:** Help logistics operators, ports, cloud/AI vendors, payment providers and blockchain projects inventory cryptographic dependencies, request vendor evidence, prioritize migration, and track remediation.

## 1. Evidence rules

Every claim must carry:
- subject/system and service boundary;
- exact cryptographic use (key establishment, signature, certificate, firmware validation, HSM/KMS, identity, API/TLS);
- algorithm, protocol/profile, library/provider and version where disclosed;
- evidence URL or controlled document reference, publisher, publication/check date;
- scope, limitations, reviewer and next review date.

Use four states:
- **VERIFIED:** supported by primary vendor documentation, product configuration, independent validation or reproducible test within the stated scope.
- **PARTIALLY VERIFIED:** evidence supports only a component, deployment, region, version or limited use case.
- **UNCONFIRMED:** no adequate primary evidence; absence of evidence is not proof of absence.
- **ASSESSMENT:** PORTWAY analyst's reasoned view, explicitly separated from vendor facts.

Never infer a vendor's algorithm from generic cloud marketing claims. Do not award PQC readiness because a vendor says “quantum-safe” without algorithm, protocol, version, availability, interoperability and deployment evidence.

## 2. Assessment domains

1. **Cryptographic inventory:** RSA, finite-field DH, ECDH/ECDSA/EdDSA, TLS/SSH/IPsec, PKI/certificates, code and firmware signing, HSM/KMS, backups, databases, APIs, VPNs, identity and third-party SDKs.
2. **Data exposure window:** data sensitivity, retention period, confidentiality lifetime, cross-border transfers, backups and harvest-now-decrypt-later exposure.
3. **Vendor readiness:** accountable owner, inventory coverage, roadmap, target dates, product versions, supported regions, dependencies, customer migration guidance, testing evidence, incident and deprecation policy.
4. **PQC technical fit:** ML-KEM (FIPS 203) for key establishment; ML-DSA (FIPS 204) and SLH-DSA (FIPS 205) for signatures. Assess standardized profiles and validated implementations, not algorithm names alone.
5. **Crypto agility:** protocol negotiation, algorithm identifiers, certificate/key formats, key rotation, rollback, performance, memory, bandwidth, firmware updateability, interoperability and hybrid migration.
6. **Operational assurance:** staged tests, monitoring, rollback, key compromise response, procurement clauses, service-level commitments and recurring review.

## 3. Vendor questionnaire

Request written answers and evidence for each item:
1. Which products, services, regions and versions are in scope?
2. Can you provide a cryptographic bill of materials (CBOM) or equivalent inventory?
3. Which public-key algorithms and protocols are currently used for TLS, VPN, SSH, PKI, identity, signatures, firmware, HSM/KMS and APIs?
4. Where are RSA, finite-field DH, ECDH/ECDSA or other quantum-vulnerable public-key mechanisms used?
5. Which data may need confidentiality beyond the expected migration window? What is its retention period?
6. What is your PQC migration owner, approved roadmap, milestones and funding status?
7. Which products support ML-KEM, ML-DSA or SLH-DSA today? State exact versions, profiles, regions, dependencies and limitations.
8. Is hybrid classical/PQC key establishment or signature supported? State the exact protocol and interoperability status.
9. Have implementations undergone independent cryptographic validation or relevant CMVP/FIPS validation? Provide certificate numbers and scope; do not imply algorithm validation equals whole-product validation.
10. Can firmware signatures and hardware roots of trust be upgraded in deployed devices? What is the supported device lifetime?
11. What are the performance, payload, certificate-size, memory and bandwidth impacts?
12. How are downgrade attacks, algorithm negotiation, key rotation, rollback and emergency deprecation handled?
13. Which subcontractors, cloud services, libraries and managed services remain dependencies?
14. What customer migration assistance, notice periods and support commitments are contractually available?
15. Can you provide test reports, architecture diagrams, configuration evidence and a date for the next readiness review?

## 4. Scoring rubric (triage only)

Score each domain 0–4:
- **0 — Unknown:** no answer or evidence.
- **1 — Acknowledged:** risk recognized; no complete inventory or approved plan.
- **2 — Planned:** owner and documented plan exist; coverage or evidence incomplete.
- **3 — Tested:** scoped implementation or pilot tested with evidence; gaps and rollback documented.
- **4 — Operational:** production deployment evidenced across stated scope, monitoring and lifecycle controls active.

Report both the numeric score and evidence coverage. Unknown must never be treated as “safe”. A high score is not a certification. Any critical unknown in firmware trust, key establishment, long-lived sensitive data, or vendor dependency must remain a separately visible blocker regardless of average score.

## 5. Priority model

Prioritize by:
- sensitivity and confidentiality lifetime of data;
- exposure and threat model;
- cryptographic dependency and blast radius;
- asset lifetime and upgrade difficulty;
- vendor roadmap and dependency concentration;
- feasibility and cost of staged migration.

Do not claim quantum computers currently break deployed RSA/ECC based on the cited policy announcements. The operational drivers include future cryptanalytic risk, harvest-now-decrypt-later, vendor lead times and difficult-to-update hardware.

## 6. Standards and terminology

- **FIPS 203 / ML-KEM:** key-encapsulation mechanism; used in key establishment, not as a transaction-signature replacement.
- **FIPS 204 / ML-DSA:** digital signature.
- **FIPS 205 / SLH-DSA:** stateless hash-based digital signature.
- Hybrid approaches may be transitional; record exact protocol profiles and interoperability. “Supports ML-DSA” alone does not make a blockchain, cloud service or organization quantum-safe.
- NIST IR 8547 (final, October 2026) is a transition roadmap; timelines and deprecation scope differ by technology and application.
- NSA's 2 December 2026 advisory is specifically directed at National Security Systems owners/operators/vendors, including CNSA 2.0 procurement requirements. It is not automatically a legal mandate for every private company or blockchain project.
- NCSC's 2 December 2026 statement emphasizes its existing migration timeline and completion of highest-priority actions by 1 January 2031. Do not simplify this into a universal deadline for every system.

## 7. Project-specific investigation queue

All entries begin **UNCONFIRMED** until primary evidence is obtained.

| Entity | Scope to investigate |
|---|---|
| Pi Network | wallet/transaction signature scheme, Stellar Core protocol dependencies, node/operator identity, SDK/TLS, governance and migration path |
| InterLink | wallet and token signature dependencies, identity/KYC authentication, staking contracts, custody and vendor services |
| SidraChain | transaction signatures, wallet/key management, validator/node authentication, SidraDEX and custody dependencies |
| Uplink | device firmware signing, hardware roots of trust, network authentication, update lifecycle and IoT vendor dependencies |
| OpenPay | first identify the exact legal entity/product; then TLS/API, payment authentication, custody, HSM/KMS and processors |
| PORTWAY SI | Cloudflare edge/TLS/Access, Workers runtime, GitHub Actions/signing, AI provider, DNS/domain registrar, D1/KV, backup/export, admin identity and third-party libraries |

No project should be marked PQC-ready without project-specific primary evidence and a defined assessment boundary.

## 8. PORTWAY SI internal scope

Create a separate asset inventory for:
- Cloudflare: TLS profiles, Access/JWT signing and verification, Workers runtime, D1/KV, backups and key management;
- GitHub: account MFA/passkeys, Actions OIDC, artifact provenance/signing, dependency chain and repository secrets;
- AI providers and APIs: transport, service identity, data retention, model/service dependencies and contractual roadmap;
- Pi Browser integration: SDK, authentication boundary and third-party dependencies;
- domain, DNS, email and certificate providers.

Important: PORTWAY SI does not control the underlying Cloudflare, GitHub, Pi or AI-provider cryptographic implementation. It can inventory its use, request provider evidence, configure supported controls, test its own application dependencies and track supplier commitments. Do not claim PQC support until the provider documents the exact service, region and protocol.

## 9. Delivery workflow

1. Define scope and asset owner.
2. Inventory cryptographic dependencies and classify data lifetime.
3. Send vendor questionnaire and capture primary evidence.
4. Score each domain; publish evidence coverage and critical unknowns.
5. Agree staged test plan, interoperability, rollback and success criteria.
6. Track remediation and review supplier roadmap at least quarterly.

## 10. Primary references

- NSA, 2 Dec 2026: https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
- NCSC, 2 Dec 2026: https://www.ncsc.gov.uk/news/ncsc-advises-urgent-action-on-migration-to-post-quantum-cryptography
- NSA / ASD ACSC / CISA vendor questions, 4 Nov 2026: https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4641375/nsa-joins-asds-acsc-and-cisa-to-provide-practical-questions-to-evaluate-third-p/
- NIST IR 8547 final: https://csrc.nist.gov/pubs/ir/8547/final
- NIST PQC standards: https://csrc.nist.gov/projects/post-quantum-cryptography
