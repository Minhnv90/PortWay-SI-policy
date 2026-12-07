# PORTWAY SI — Future Identity, KYC/KYB & Delegated Access Roadmap

**Status:** FUTURE DESIGN / NOT IMPLEMENTED  
**Governance:** Documentation only. No authorization to change application code, authentication flows, database schemas, migrations, D1/KV, secrets, infrastructure, or Production deployment.  
**Architecture principle:** Independent application; **Web2 First — Web3 Optional**.

## 1. Purpose and scope

Define a future identity and verification model for individual users, companies, legal representatives, employees, and business partners using PORTWAY SI for logistics, ports, industrial, and trade-information workflows. Verification establishes claims about a person or organization; it does not automatically grant access to business workspaces, records, or transactions.

## 2. Separate the concepts

- **Identity:** the individual or legal entity represented.
- **Authentication:** proof that the current actor controls an account/authenticator.
- **Authorization:** permissions within a workspace, zone, resource, or business workflow.
- **KYC:** verification of an individual, where lawful and necessary.
- **KYB:** verification of a company/legal entity and relevant attributes.
- **Representation/delegation:** a separately evidenced relationship allowing a person to act for an organization.
- **Workspace/RBAC:** the application access-control boundary; never infer it from KYC/KYB status.

KYC/KYB is not authorization. A verified company or representative must still have explicit workspace membership, an approved role, and resource-level permissions.

## 3. Future capability areas

### 3.1 Individual account and authentication
- Web2 business account as the default access path.
- Passkeys/WebAuthn as an optional stronger authentication method.
- Step-up authentication for high-impact actions, sensitive exports, role changes, and account recovery.
- Device/session inventory, expiry, revocation, and suspicious-activity handling.
- Secure recovery for lost/replaced devices without silently bypassing authorization.

### 3.2 Company KYB
Potential verification attributes, subject to jurisdiction and purpose:
- Legal name, registration identifier, jurisdiction, and status.
- Registered address and relevant business activity.
- Authorized representative and evidence of authority.
- Verification provider, evidence provenance, checked-at time, expiry, and review status.
- Change monitoring and re-verification triggers.

Store the minimum necessary result and provenance. Avoid retaining full identity/company documents unless there is a documented lawful need, approved retention schedule, and appropriate safeguards.

### 3.3 Representative and employee delegation
- Distinguish owner, legal representative, delegated representative, employee, contractor, and external partner.
- Record who delegated authority, to whom, for which organization/workspace, which actions, effective dates, and evidence.
- Support limited scopes, expiry, suspension, and immediate revocation.
- Do not infer authority from email domain, job title, KYC pass, or informal claims alone.
- Require additional approval for high-impact roles and sensitive business operations.

### 3.4 Verification lifecycle and exceptions
Model states such as not_started, pending, verified, needs_review, expired, rejected, suspended, and revoked. Define allowed transitions, reviewer identity, evidence references, timestamps, reasons, and audit events.

For external provider outage, delay, or dispute:
- Fail closed for high-risk actions.
- Permit only explicitly approved low-risk read-only workflows, if the business owner defines them.
- Never silently convert pending/rejected to verified.
- Provide manual review with separation of duties and an auditable decision.

## 4. Workspace, zone, and RBAC boundaries

Keep identity/verification separate from tenant ownership and access policy. Every protected request must validate:
1. authenticated principal and active session;
2. organization/workspace membership;
3. verified and current delegation/representation where required;
4. role and resource-level permission;
5. zone/tenant ownership invariants;
6. action-specific approval and audit requirements.

Workspace ID, zone key, or organization ID supplied by a client must never be trusted as proof of ownership. Tenant ownership must be immutable through ordinary upsert/update flows. Enforce least privilege and deny by default.

## 5. Privacy, security, and audit

- Purpose limitation, data minimization, retention schedules, and deletion rules.
- Separate personal KYC evidence from company KYB evidence and operational business records.
- Encrypt sensitive evidence and restrict access to specifically authorized reviewers.
- Keep append-only or tamper-evident audit history for verification, delegation, role, and ownership changes.
- Record provenance and freshness; display evidence status clearly (verified / reviewing / inference / rumor) without conflating research confidence with legal verification.
- Define data-subject rights, correction/dispute, provider contracts, jurisdiction, and cross-border transfer review before integration.

## 6. Threat model to review

- Forged company records or representative authority.
- Employee impersonation, stale delegation, and privilege escalation.
- Cross-tenant/workspace/zone data leakage.
- Client-controlled tenant identifiers and ownership reassignment.
- Self-approval, reviewer collusion, and audit tampering.
- KYC/KYB document leakage, vendor compromise, and stale verification.
- Provider outage, webhook spoofing, replay, and inconsistent status transitions.
- Account takeover and abusive recovery.

## 7. Required tests and acceptance gates

- Individual KYC and company KYB pending/verified/rejected/expired/revoked states.
- Representative authority evidence, scope, expiry, and revocation.
- Employee invitation, delegation, role change, and termination.
- Cross-tenant, cross-workspace, and cross-zone isolation.
- Attempted client-side workspace/zone substitution and tenant ownership mutation.
- Separation of duties; prohibit self-approval where required.
- Provider outage, delayed callback, duplicate/replayed callback, and manual review.
- Audit completeness, immutability, evidence provenance, and retention.
- Passkey/session recovery, step-up auth, rate limiting, and abuse tests.

Acceptance requires source review, isolated test evidence, privacy/legal review, operational runbooks, and explicit owner approval. CI success alone is insufficient.

## 8. Implementation boundary and dependencies

This roadmap is not an implementation ticket and does not authorize changes. Do not integrate KYC/KYB providers, identity-document storage, Passkeys, or new identity infrastructure until current PORTWAY SI P0 work is complete, staging is independently accepted, and the owner gives separate explicit approval. Keep PORTWAY SI isolated from HEALTH SI identity stores, secrets, databases, and authorization policies.

## 9. Decision log

- Identity ≠ Authentication ≠ Authorization.
- KYC/KYB is verification, not authorization.
- Representation/delegation must be evidenced, scoped, time-bound, and revocable.
- Workspace/RBAC and tenant ownership are enforced independently.
- Web2 First — Web3 Optional.
- Verify before integrate; document, audit, and obtain owner approval before implementation.
