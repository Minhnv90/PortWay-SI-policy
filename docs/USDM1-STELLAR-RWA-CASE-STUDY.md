# PORTWAY SI — USDM1 / Stellar RWA Case Study

**Evidence status:** Official issuer, Ministry of Finance and Stellar announcements reviewed on 3 December 2026. This is a public-source case study, not investment, legal, credit, custody or technical-security advice.

## Executive finding

USDM1 is a U.S.-dollar-denominated sovereign debt instrument issued by the Republic of the Marshall Islands (RMI), natively onchain. It is not U.S. government debt, not a U.S. Treasury security, not a stablecoin and not a CBDC. RMI's Ministry of Finance describes each unit as redeemable at par in U.S. dollars and backed 1:1 by short-dated U.S. Treasury instruments held in segregated custody by a U.S. trust company. Issuance, collateral and redemption are governed under New York law in a Brady-bond style framework. The Ministry says the instrument is supervised by the Marshall Islands Monetary Authority.

Official issuer description: https://mof.gov.mh/usdm1/

## Evidence ledger

| Claim | Status | Evidence / limits |
|---|---|---|
| RMI is the issuer; USDM1 is a USD-denominated sovereign obligation | **VERIFIED** | RMI Ministry of Finance issuer page and Stellar press materials |
| 1:1 backing by short-dated U.S. Treasury instruments in segregated custody | **VERIFIED AS ISSUER-DISCLOSED STRUCTURE** | Issuer page; independent collateral audit and current reserve balance should be separately requested |
| USDM1 is not a stablecoin or CBDC | **VERIFIED** | Explicitly stated by RMI Ministry of Finance |
| ENRA government benefit disbursements use Stellar/Lomalo as a channel | **VERIFIED** | SDF announcement and RMI ENRA page; blockchain is one option alongside checks and bank deposits |
| First institutional repo on Stellar using USDM1 collateral completed | **VERIFIED AS ANNOUNCED BY STELLAR / COUNTERPARTIES** | Ascend and M1X Global announcement |
| 72 automated hourly rolls from 16–19 October; SOFR + 10 bps; 3.98% annualized; 2% haircut; max 98% LTV; repayment and collateral return completed | **VERIFIED AS TRANSACTION TERMS REPORTED BY ANNOUNCERS** | Not independently audited transaction data in this case-study file |
| Low-cost cross-border remittances are a proven large-scale USDM1 use case | **NOT ESTABLISHED BY THE SOURCES REVIEWED** | Treat as a potential capability or stated objective until volumes, corridors, costs and settlement evidence are published |
| SEC endorsement, guarantee or approval of investment quality | **FALSE / NOT IMPLIED** | Securities registration/effectiveness is not SEC endorsement or a guarantee; verify exact filing status and offering jurisdiction before making any current legal claim |

Primary sources:
- RMI Ministry of Finance — USDM1: https://mof.gov.mh/usdm1/
- RMI Ministry of Finance — ENRA: https://mof.gov.mh/usdm1/enra/
- Stellar Development Foundation — ENRA on-chain disbursement: https://stellar.org/press/world-s-first-on-chain-disbursement-of-universal-basic-income-delivered-on-the-stellar-network-via-digital-sovereign-bond-usdm1
- Stellar — Ascend and M1X Global first institutional repo: https://stellar.org/press/ascend-and-m1x-global-complete-first-institutional-repo-on-stellar-using-usdm1-secured-sovereign-bond
- RMI Ministry of Finance — Financial Access and the Path to USDM1: https://mof.gov.mh/usdm1-whitepaper/
- IMF Country Report No. 25/321 (2025): https://www.imf.org/-/media/files/publications/cr/2025/english/1mhlea2025001-source-pdf.pdf

## ENRA: public benefit distribution

RMI describes ENRA as a quarterly benefit distribution to eligible citizens. The Ministry's ENRA page says distributions began in November 2025 and are planned quarterly. The SDF announcement describes the Stellar disbursement channel through Lomalo, a citizen wallet built with Crossmint. The RMI whitepaper says the initial ENRA channels included paper checks, direct deposits and a blockchain wallet option. Eligibility and entitlements remain administered by the Marshall Islands Social Security Administration; the Ministry provides fiscal oversight.

This distinction matters: Stellar is a distribution and settlement rail; it does not itself determine citizen eligibility, create the benefit entitlement, or replace the government's statutory administration.

Sources:
- https://mof.gov.mh/usdm1/enra/
- https://stellar.org/press/world-s-first-on-chain-disbursement-of-universal-basic-income-delivered-on-the-stellar-network-via-digital-sovereign-bond-usdm1
- https://mof.gov.mh/usdm1-whitepaper/

## Institutional repo: what was demonstrated

The Stellar announcement reports an institutional repurchase agreement executed through Ascend's institutional credit facility and Stellar smart contracts. Reported parameters:
- 72 consecutive automated hourly rolls between 16 and 19 October, including overnight and weekend periods;
- financing price SOFR + 10 basis points, reported as 3.98% annualized;
- 2% collateral haircut and maximum 98% loan-to-value;
- repayment and return of USDM1 collateral at close;
- smart-contract support for collateral pledge, financing, automated rolls, repayment and collateral release;
- USDC price feed and USDM1 published par redemption value used in collateral valuation;
- identity, permissions, compliance rules and operational controls within Ascend's infrastructure.

These are transaction-specific terms reported by the announcing parties. They do not establish that every tokenized sovereign bond is eligible collateral, that the same terms are available to other borrowers, or that the transaction removes issuer, counterparty, liquidity, custody, legal or operational risk.

Source: https://stellar.org/press/ascend-and-m1x-global-complete-first-institutional-repo-on-stellar-using-usdm1-secured-sovereign-bond

## Risk and due diligence checklist

Before treating this as an investable or reusable template, verify:
1. Issuer credit and sovereign-debt capacity; payment and redemption obligations.
2. Current collateral balance, valuation frequency, top-up triggers, custody segregation, trustee and collateral-agent duties, liens and enforcement rights.
3. Bondholder registration, wallet registration, beneficial ownership, transfer restrictions and enforceable rights.
4. Applicable securities laws and investor eligibility in each jurisdiction; registration is not regulator endorsement.
5. Smart-contract audit, upgrade/admin keys, oracle design, pause/freeze, failure recovery and dispute process.
6. Repo counterparty credit, master agreement, margin calls, liquidation rights, rehypothecation limits and close-out netting.
7. Actual liquidity, secondary-market depth, redemption windows, fees and stress scenarios.
8. AML/CFT, sanctions screening, privacy, wallet recovery and operational support.
9. Reconciliation between onchain token supply, bond register, trustee records and collateral statements.
10. Independent assurance reports and periodic disclosure.

The IMF's 2025 country report discussed legal, financial-integrity, institutional-capacity and fiscal risks around USDM1. This is an important counterweight to promotional announcements and should remain in the evidence pack: https://www.imf.org/-/media/files/publications/cr/2025/english/1mhlea2025001-source-pdf.pdf

## PORTWAY SI — Vietnam logistics and trade-finance application

The transferable lesson is not “issue a token for every cargo document.” It is to connect legal rights, verified counterparties, evidence of goods/services, receivables, collateral control, financing contracts, settlement and dispute handling.

Potential product discovery areas:
- Digitized evidence packages for bills of lading, warehouse receipts, delivery orders, customs and inspection records.
- Verified receivable workflows: invoice, proof of delivery, acceptance, debtor confirmation, assignment/notice and payment status.
- Warehouse collateral monitoring: asset identity, quantity, location, insurance, inspection, liens, release conditions and duplicate-pledge prevention.
- Trade-finance partner directory: banks, factoring firms, insurers, surveyors, warehouses, carriers and licensed digital-asset/custody providers.
- Financing workflow tracking: eligibility checklist, data room, approvals, conditions precedent, drawdown, repayment and audit trail.

### Non-negotiable boundaries

- A token or database record does not itself create legal title, negotiable-document status, perfected security interest or priority over competing creditors.
- A digital copy of a bill of lading or warehouse receipt is not automatically legally equivalent to the original or an electronic transferable record.
- Asset existence, ownership, quantity, quality, location and absence of prior liens need independent verification.
- PORTWAY SI should initially provide workflow software, evidence organization, partner discovery and research support—not lend money, custody assets, underwrite securities, broker investments or promise legal enforceability.
- Any pilot involving receivables, warehouse goods or transferable documents requires Vietnamese legal review, licensed financial partners, clear data/controller roles and contractual allocation of fraud, loss and dispute risk.

## PORTWAY product opportunity

Build a **Trade Asset Evidence & Finance Readiness** workflow:
1. Create a shipment / warehouse / receivable case.
2. Attach source documents and provenance (issuer, date, reference, hash, verifier).
3. Verify parties and authority (KYB, signatory, mandate, counterparty confirmation).
4. Record asset/claim status, location, inspection, insurance and encumbrance checks.
5. Generate a structured evidence pack and unresolved-risk list.
6. Route the pack to a licensed bank/factor/insurer/warehouse partner.
7. Track partner decision and conditions; no automated financing or token issuance in the first release.

This is a product discovery specification, not a claim that PORTWAY has already implemented the workflow or that any Vietnamese asset is legally tokenizable.

## Evidence classification

- **VERIFIED:** primary issuer or network announcement supports the narrow statement.
- **PARTIALLY VERIFIED:** announcement exists but independent operational, reserve, volume or audit data is missing.
- **UNCONFIRMED:** not supported by adequate primary evidence.
- **ANALYSIS:** PORTWAY interpretation or proposed product direction, not a source fact.

Last reviewed: 3 December 2026.
