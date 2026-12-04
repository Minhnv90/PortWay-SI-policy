# PORTWAY SI — Logistics & Industrial Cyber Resilience Specification v1
**Status:** Draft / staging-only  
**Scope:** PORTWAY SI application, tenant workspaces, logistics intelligence, partner/supplier records, RFQ/quote workflows, APIs, D1/KV, MCP and scheduled jobs.  
**Out of scope:** Direct control, configuration or operation of port OT/ICS, PLC, SCADA, industrial safety systems, vessels, cranes, power or other physical equipment.

## 1. Security principles
- Independent tenant isolation for every organization/workspace.
- Web2-first business workflows; Web3 optional only where justified.
- AI provides analysis and recommendations; authorized customer personnel approve business actions.
- Deny by default; least privilege; MFA and verified identity for privileged access.
- Evidence-first risk reporting: source, observation time, confidence and review status.
- No sensitive customer, supplier or operational data on public blockchains.
- PORTWAY must not claim live OT/ICS monitoring without an authorized integration and verified telemetry.

## 2. Required controls
| ID | Control | Acceptance evidence |
|---|---|---|
| P-CY01 | Cloudflare Access/JWT validation (issuer, audience, signature, expiry, nbf, algorithm) | Valid/invalid token test matrix |
| P-CY02 | Tenant/workspace isolation on every read/write | Cross-tenant API tests for organizations, leads, RFQs and quotes |
| P-CY03 | Role-based access (owner/admin/analyst/sales/viewer) | Allow/deny matrix and audit records |
| P-CY04 | Supplier/partner risk records include evidence, source and review date | Fixture and API response validation |
| P-CY05 | Logistics/IT/OT disruption intelligence is source-attributed and time-stamped | Sample report with source and confidence |
| P-CY06 | Business continuity scenarios for route, port, carrier and supplier disruption | Human-reviewed scenario and owner approval |
| P-CY07 | MCP is read-only; no tool can issue OT/ICS control commands | Tool permission inspection and negative write test |
| P-CY08 | Cron retry is idempotent and overlap-safe | Duplicate/retry/overlap tests |
| P-CY09 | Backup, restore, audit and incident response are tenant-aware | Restore drill and redacted audit evidence |

## 3. Five-area research coverage
Maintain separate, source-backed risk profiles for:
1. Cái Mép–Thị Vải — port and logistics continuity.
2. Long Sơn–Phú Mỹ — industrial, energy and logistics dependencies.
3. Gành Rái — regional maritime and infrastructure dependencies.
4. Cần Giờ — regional connectivity and logistics dependencies.
5. Vũng Tàu — port services, offshore-energy and industrial logistics.

These are research scopes, not claims that a site has a vulnerability or active incident. Do not infer live facility status from public reporting alone.

## 4. OT/ICS safety boundary
- No direct PLC/SCADA connection or write path in the product.
- No scanning, probing, patching, rebooting or configuration changes against OT assets.
- OT information may be analyzed only when lawfully supplied by an authorized owner and sanitized for the intended purpose.
- Any future OT integration requires separate owner authorization, safety engineering, network architecture review, vendor coordination, isolated test environment and formal acceptance.
- AI recommendations must never automatically trigger physical operations or safety-critical changes.

## 5. Test plan
| Test ID | Scenario | Pass condition |
|---|---|---|
| P-CY-T01 | Invalid/expired/wrong-issuer/wrong-audience JWT | 401/403; no tenant data |
| P-CY-T02 | Tenant A attempts to read/write Tenant B records | Denied across all tenant APIs |
| P-CY-T03 | needs_review logistics source | Excluded from retrieval and customer reports |
| P-CY-T04 | MCP write attempt | No write-capable tool or operation available |
| P-CY-T05 | Cron retry/overlap | Idempotent result; no duplicate business records |
| P-CY-T06 | Risk report provenance | Source, timestamp, confidence and review status present |
| P-CY-T07 | Attempted OT/ICS command or integration | No command path exists; request rejected |
| P-CY-T08 | Backup/restore drill | Tenant isolation and integrity preserved |
| P-CY-T09 | Role permissions | Unauthorized role cannot approve or mutate restricted records |

## 6. Release gates
- Dedicated PORTWAY staging D1/KV/secrets verified; no HEALTH resources or data shared.
- Apply migrations only after JWT and tenant-isolation tests pass and owner approves the exact staging database.
- CI passes on exact commit SHA; independent security review recorded.
- P-CY-T01..T09 evidence includes commit SHA, environment, test ID, UTC+7 timestamp and redacted output.
- No production deployment or live OT/ICS integration without explicit owner approval.
