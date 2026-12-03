# PORTWAY SI — Vietnam Trade Evidence Workflow & Regulatory Perimeter

**Review date:** 3 December 2026  
**Status:** Product requirements and preliminary legal issue-spotting; not a legal opinion. A Vietnamese lawyer and relevant licensed partners must validate any live pilot before customer use.

## 1. Product boundary

PORTWAY SI is an enterprise workflow and evidence-management service for logistics and trade operations. The first release may:
- create shipment, warehouse-stock, delivery and receivable cases;
- organize documents and provenance metadata;
- track KYB, mandate, signatory and counterparty confirmations;
- record inspection, insurance, location, quantity and encumbrance-check outcomes;
- produce an exportable evidence pack, exception list and audit history;
- help users discover and contact licensed banks, factors, insurers, surveyors, warehouses and carriers.

The first release must not:
- accept, hold, transfer, exchange or redeem customer money or digital assets;
- lend, arrange lending, underwrite, guarantee, broker or recommend securities/investments;
- issue tokens representing goods, receivables, debt or ownership;
- claim that a hash, NFT, database entry or uploaded scan creates title, negotiability, perfection, priority or enforceability;
- represent that PORTWAY is a bank, payment intermediary, custodian, factor, insurer, legal adviser or regulator-approved sandbox participant.

## 2. Vietnam legal reference register — narrow, source-led

| Instrument | Confirmed scope from reviewed source | Product implication | What must not be inferred |
|---|---|---|---|
| Law on Electronic Transactions 20/2023/QH15, effective 1 July 2024 | Governs transactions by electronic means. Article 1(2) says it does not prescribe the contents, conditions and forms of transactions; where another law requires or prohibits a form, that law remains relevant. | Preserve integrity, accessibility, origin, timestamps, version history, access controls and evidence of consent/signature where applicable. | Electronic form alone does not make every document transferable, negotiable or equivalent to an original under every specialist law. |
| Decree 94/2025/ND-CP, effective 1 July 2025 | Banking-sector controlled testing covers credit scoring, Open API data sharing and P2P lending, subject to approval and certificate scope. | Do not describe PORTWAY's evidence workflow or partner directory as covered by the sandbox. If a future feature enters one of those activities, assess eligibility and obtain specialist advice/approval before launch. | Sandbox is not a blanket fintech licence and approval does not waive other business/investment conditions. |
| Decree 52/2024/ND-CP, effective 1 July 2024 | Regulates non-cash payments and payment-service/intermediary-payment matters. | Keep money movement outside PORTWAY in release 1; direct payment execution to the customer's bank or appropriately licensed provider. | A software workflow or blockchain settlement integration does not automatically authorize PORTWAY to provide payment services. |

Primary / government sources:
- Law 20/2023/QH15 full text: https://vbpl.moj.gov.vn/bovanhoathethao/Pages/vbpq-toanvan.aspx?ItemID=165913
- Decree 94/2025/ND-CP official Government Gazette: https://congbao.chinhphu.vn/tai-ve-van-ban-so-94-2025-nd-cp-44816-56196
- Government explanation of Decree 94: https://en.baochinhphu.vn/govt-decrees-regulatory-sandbox-mechanism-in-banking-sector-111250502092002912.htm
- Decree 52/2024/ND-CP Government document record: https://chinhphu.vn/?docid=210262&pageid=27160

**Legal review still required:** electronic bills of lading and transferable records; maritime and carriage documents; warehouse receipts and warehouse operator obligations; assignment and notice of receivables; secured transactions and registration/perfection; insolvency priority; personal data and cross-border processing; cybersecurity; AML/CFT and sanctions responsibilities; foreign exchange and cross-border payments; tax and e-invoices; consumer and competition rules. This register is intentionally incomplete and must be refreshed before a live pilot.

## 3. Minimum data model

### Case
- case_id (random opaque identifier; no customer name in URL)
- case_type: SHIPMENT | WAREHOUSE_STOCK | RECEIVABLE | DELIVERY
- customer_org_id; created_by; created_at; updated_at
- route / port / facility references where relevant
- lifecycle_status: DRAFT | EVIDENCE_PENDING | UNDER_REVIEW | READY_TO_SHARE | SHARED_WITH_PARTNER | CLOSED | DISPUTED

### Evidence item
- evidence_id; case_id; evidence_type
- issuer / source organization; source reference; issue date; received timestamp
- file object reference; SHA-256 digest; media type; version
- verification_status: NOT_CHECKED | SOURCE_CONFIRMED | COUNTERPARTY_CONFIRMED | INDEPENDENTLY_INSPECTED | REJECTED | EXPIRED
- verified_by; verification_method; verification_timestamp
- sensitivity: INTERNAL | CONFIDENTIAL | RESTRICTED
- expiry date; supersedes_evidence_id; exception notes

A file hash proves only that a later file matches the hashed bytes; it does not prove that the original content was true, authorized or legally effective.

### Party and authority
- legal entity name and jurisdiction; registration identifier (restricted)
- KYB source and checked date; beneficial ownership status where lawfully collected
- representative, role, signatory authority, mandate validity and scope
- counterparty confirmation channel and evidence reference
- status: UNCHECKED | MATCHED | NEEDS_REVIEW | FAILED

Avoid collecting national ID scans or personal data unless necessary, lawful, access-controlled and covered by a retention schedule. Never place secrets, wallet seed phrases, private keys, passwords or bank credentials in evidence fields.

### Asset / claim
- asset_or_claim_id; type; quantity and unit; description
- location and custodian; inspection source/date; condition
- insurance provider/policy reference/coverage period
- owner/claimant asserted by source; independent verification status
- lien/encumbrance search source, timestamp and result
- duplicate-claim warning; release/transfer restrictions
- all ownership and lien fields must be explicitly labelled as asserted, checked or independently confirmed.

### Partner handoff
- partner organization; service category; licence/authorization evidence reference
- data-sharing purpose, scope, consent/contract basis and expiry
- package version, manifest hash, shared_by, shared_at
- partner acknowledgement, questions, decision and conditions
- revoke_access_at; retention/deletion instruction

## 4. Workflow and controls

1. **Create case:** customer selects shipment, warehouse stock, delivery or receivable. Required fields vary by case type.
2. **Upload evidence:** show issuer, date, source, version, file hash and sensitivity. Virus scan and file-type allowlist before storage.
3. **Verify parties:** KYB source/date, authority and counterparty confirmation. A registry lookup is not a guarantee of solvency or absence of fraud.
4. **Verify operational facts:** inspection, proof of delivery, quantity, location, insurance and custodian confirmation. Distinguish customer assertion from third-party verification.
5. **Check exceptions:** missing/expired evidence, conflicting quantities, altered documents, duplicate invoice/claim references, unverified authority, stale lien search and inconsistent counterparties.
6. **Generate evidence pack:** PDF/ZIP manifest with source, version, hash, verification status, unresolved exceptions and generation timestamp. Never remove the original source file.
7. **Share with partner:** explicit user action, least-privilege link, expiry, download log and revocation. Do not share by default.
8. **Partner outcome:** record acknowledgement, decline, conditional request or completed review. PORTWAY does not decide credit eligibility.
9. **Close and retain:** apply customer contract and legal retention schedule; support export, correction, access log and deletion where legally permitted.

## 5. Initial release acceptance criteria

- Multi-tenant isolation: user from Organization A cannot read, enumerate, export or mutate Organization B data.
- Role matrix: OWNER, CASE_EDITOR, VERIFIER, VIEWER, PARTNER_REVIEWER; deny by default.
- Evidence immutability: replacement creates a new version; prior versions and audit events remain traceable.
- Provenance: every verification decision records who, when, method and source.
- Integrity: SHA-256 is computed server-side after upload; download re-check can detect byte mismatch.
- Truth labels: user-supplied, registry-matched, counterparty-confirmed and independent-inspection states are visually distinct.
- Privacy: no public case URLs, no sensitive metadata in logs, export/share actions audited, retention configurable.
- Sharing: explicit confirmation, scoped package, expiry and revocation.
- Security: upload allowlist, malware scanning, size limits, rate limits, CSRF/CORS controls, signed download URLs and secret redaction.
- Resilience: backups and restore test before production; D1/KV failures fail closed for access decisions.
- No finance action: no loan application submission, disbursement, payment initiation, token minting or collateral transfer in release 1.

## 6. Commercial pilot candidates

Start with a small paid workflow where PORTWAY can save coordination time without handling funds:
1. Shipment-document completeness and discrepancy pack for a freight forwarder.
2. Proof-of-delivery and invoice/receivable evidence pack for a shipper or carrier.
3. Warehouse stock inspection and insurance evidence register for a warehouse operator.

Potential operating geography: Cái Mép–Thị Vải, Phú Mỹ–Long Sơn, Cần Giờ and Vũng Tàu. Select one pilot customer and one case type first; do not launch a broad marketplace before there is a repeatable workflow.

Suggested pricing experiments (not market-validated): per case/evidence pack, monthly organization subscription, or paid partner onboarding. Validate willingness to pay with interviews and a real pilot; do not promise financing approval or lower borrowing rates.

## 7. Evidence labels

- **VERIFIED:** directly supported by an official primary source or independently checked record.
- **SOURCE-DECLARED:** stated by issuer, customer or counterparty but not independently verified.
- **COUNTERPARTY-CONFIRMED:** confirmed by the named counterparty through a recorded channel.
- **INDEPENDENTLY-INSPECTED:** checked by an identified qualified third party within stated scope/date.
- **UNCONFIRMED:** insufficient evidence.
- **ANALYSIS:** PORTWAY interpretation or product hypothesis.

Every displayed status must include source, date and scope. A verification status must never imply a legal opinion, credit rating or guarantee.
