# PORTWAY SI — Ports / Airports / Legal Evidence Registry
Status: PROPOSED DESIGN ONLY — NOT MIGRATED, NOT SEEDED, NOT RUNTIME-VERIFIED.
No worker code, D1, KV, Cloudflare binding or production data is changed by this document.

## Rules
- UN/LOCODE identifies a port/location; it is not an airport code. Store airport IATA (3 chars) and ICAO (4 chars) separately.
- Separate lifecycle from trust: PLANNED | UNDER_CONSTRUCTION | LICENSED_OPERATIONAL | SUSPENDED; trust: VERIFIED | REVIEWING | INFERENCE | RUMOR.
- RFQ must fail closed. Client-supplied VERIFIED/RFQ flags are never authoritative.
- Preserve issuer, source URL, document number, effective/expiry dates, retrieved_at, SHA-256, reviewer and review time.
- Use UTC ISO-8601. Avoid storing personal/sensitive source documents unless lawful basis, access, retention and consent are approved.

## Illustrative SQLite / D1-compatible schema
```sql
PRAGMA foreign_keys = ON;

CREATE TABLE ports_registry (
 port_id TEXT PRIMARY KEY,
 un_locode TEXT NOT NULL UNIQUE CHECK(length(un_locode)=5),
 country_code TEXT NOT NULL DEFAULT 'VN' CHECK(length(country_code)=2),
 name TEXT NOT NULL, name_local TEXT,
 port_group INTEGER CHECK(port_group BETWEEN 1 AND 5),
 port_type TEXT NOT NULL CHECK(port_type IN ('SEAPORT','INLAND_PORT','ICD','TERMINAL')),
 lifecycle_status TEXT NOT NULL CHECK(lifecycle_status IN ('PLANNED','UNDER_CONSTRUCTION','LICENSED_OPERATIONAL','SUSPENDED')),
 trust_status TEXT NOT NULL DEFAULT 'REVIEWING' CHECK(trust_status IN ('VERIFIED','REVIEWING','INFERENCE','RUMOR')),
 latitude REAL CHECK(latitude BETWEEN -90 AND 90),
 longitude REAL CHECK(longitude BETWEEN -180 AND 180),
 rfq_enabled INTEGER NOT NULL DEFAULT 0 CHECK(rfq_enabled IN (0,1)),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CHECK(rfq_enabled=0 OR (lifecycle_status='LICENSED_OPERATIONAL' AND trust_status='VERIFIED'))
);

CREATE TABLE airports_registry (
 airport_id TEXT PRIMARY KEY,
 iata_code TEXT UNIQUE CHECK(iata_code IS NULL OR length(iata_code)=3),
 icao_code TEXT UNIQUE CHECK(icao_code IS NULL OR length(icao_code)=4),
 name TEXT NOT NULL, country_code TEXT NOT NULL DEFAULT 'VN',
 lifecycle_status TEXT NOT NULL CHECK(lifecycle_status IN ('PLANNED','UNDER_CONSTRUCTION','OPERATIONAL','SUSPENDED')),
 latitude REAL CHECK(latitude BETWEEN -90 AND 90),
 longitude REAL CHECK(longitude BETWEEN -180 AND 180),
 source_url TEXT, checked_at TEXT NOT NULL
);

CREATE TABLE nearest_airports (
 port_id TEXT NOT NULL REFERENCES ports_registry(port_id),
 airport_id TEXT NOT NULL REFERENCES airports_registry(airport_id),
 rank INTEGER NOT NULL CHECK(rank>=1),
 distance_km REAL CHECK(distance_km IS NULL OR distance_km>=0),
 distance_method TEXT NOT NULL CHECK(distance_method IN ('GEODESIC','ROAD','RAIL','ROUTE_NETWORK','MANUAL_REVIEW')),
 source_url TEXT, checked_at TEXT NOT NULL,
 PRIMARY KEY(port_id,airport_id), UNIQUE(port_id,rank)
);

CREATE TABLE port_legal_documents (
 document_id TEXT PRIMARY KEY,
 port_id TEXT NOT NULL REFERENCES ports_registry(port_id),
 document_type TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('PLANNING_INVESTMENT','OPENING_OPERATION','SECURITY_STANDARDS','COMMERCIAL_TARIFF')),
 applicability TEXT NOT NULL CHECK(applicability IN ('REQUIRED','CONDITIONAL','OPTIONAL','NOT_APPLICABLE')),
 document_status TEXT NOT NULL CHECK(document_status IN ('MISSING','SUBMITTED','UNDER_REVIEW','VALID','EXPIRED','REVOKED','REJECTED')),
 issuer TEXT, document_number TEXT, source_url TEXT, restricted_object_ref TEXT,
 content_sha256 TEXT CHECK(content_sha256 IS NULL OR length(content_sha256)=64),
 issued_at TEXT, effective_at TEXT, expires_at TEXT, retrieved_at TEXT NOT NULL,
 reviewed_by TEXT, reviewed_at TEXT, review_note TEXT, created_at TEXT NOT NULL
);

CREATE TABLE terminal_certificates (
 certificate_id TEXT PRIMARY KEY,
 port_id TEXT NOT NULL REFERENCES ports_registry(port_id),
 terminal_name TEXT NOT NULL, certificate_type TEXT NOT NULL,
 issuer TEXT, certificate_number TEXT,
 certificate_status TEXT NOT NULL CHECK(certificate_status IN ('SUBMITTED','UNDER_REVIEW','VALID','EXPIRED','SUSPENDED','REVOKED','REJECTED')),
 issued_at TEXT, expires_at TEXT, source_url TEXT, restricted_object_ref TEXT,
 content_sha256 TEXT CHECK(content_sha256 IS NULL OR length(content_sha256)=64),
 verified_by TEXT, verified_at TEXT, created_at TEXT NOT NULL
);

CREATE INDEX idx_ports_lifecycle_trust ON ports_registry(lifecycle_status,trust_status);
CREATE INDEX idx_port_docs_current ON port_legal_documents(port_id,category,document_status,expires_at);
CREATE INDEX idx_terminal_certs_current ON terminal_certificates(port_id,certificate_status,expires_at);
```

## Evidence categories
| Category | Evidence candidates | Applicability |
|---|---|---|
| PLANNING_INVESTMENT | Planning decision, investment approval, land/water allocation, construction/environment/fire approvals | Planning does not prove operation |
| OPENING_OPERATION | Official port/berth opening decision, operating eligibility, latest maritime notice/depth, customs/ICD designation when claimed | Required for operational/RFQ claims as applicable |
| SECURITY_STANDARDS | ISPS/PFSP, oil/chemical response, ISO, Green Port, AEO/C-TPAT | Conditional by route, facility, claim and law; not universally mandatory |
| COMMERCIAL_TARIFF | Published operator tariff, terminal fact sheet/equipment/EDI/API evidence | Required only for the specific commercial claim; distinguish tariff from regulated ceiling/floor |

A document's presence is not authenticity. Check official issuer, asset scope, validity, revocation, signature/publication and reviewer authority.

## RFQ eligibility — fail closed
All conditions must hold: lifecycle LICENSED_OPERATIONAL; trust VERIFIED; all applicable required documents VALID and in date; conditional documents have explicit applicability decisions; authorized human approval is tied to the exact evidence-set version; no suspension, expiry, conflict or stale approval. PLANNED, UNDER_CONSTRUCTION, SUSPENDED, missing/expired/revoked evidence or changed evidence set forces RFQ OFF. Recompute server-side on each RFQ create/submit; never trust a client flag.

Minimal illustrative predicate (not sufficient alone for authorization):
```sql
SELECT p.port_id FROM ports_registry p
WHERE p.port_id = ?
 AND p.lifecycle_status='LICENSED_OPERATIONAL'
 AND p.trust_status='VERIFIED'
 AND p.rfq_enabled=1
 AND NOT EXISTS (
   SELECT 1 FROM port_legal_documents d
   WHERE d.port_id=p.port_id AND d.applicability='REQUIRED'
    AND (d.document_status<>'VALID' OR (d.expires_at IS NOT NULL AND d.expires_at<=?))
 );
```
Production implementation also needs category coverage, conditional applicability, certificate expiry, reviewer role, evidence-set version, audit history and tenant authorization.

## JSON example (illustrative only)
```json
{"port_id":"vn-port-example","un_locode":"XXXXX","country_code":"VN","name":"Example port record","port_group":4,"port_type":"SEAPORT","lifecycle_status":"PLANNED","trust_status":"REVIEWING","rfq_enabled":false}
```
XXXXX is a placeholder, not an assigned UN/LOCODE. Verify every code against current official releases before import. Do not seed the example.

## Required tests before implementation
- PLANNED / UNDER_CONSTRUCTION / SUSPENDED cannot enter RFQ.
- LICENSED_OPERATIONAL without required evidence cannot enter RFQ.
- Missing, expired, revoked, rejected or stale approval disables RFQ.
- Conditional evidence requires explicit applicability.
- Cross-tenant document/certificate/airport references fail closed.
- Reviewer role and evidence version checked server-side.
- Resubmission/revocation invalidates approval; audit is append-only.
- CAS conflict, idempotent duplicate and mismatched replay behavior.
- UN/LOCODE vs IATA vs ICAO validation kept separate.
- Nearest-airport rank stores distance method, source and timestamp.

## NOT VERIFIED / owner decisions
Final mandatory-document matrix by asset/service; official dataset versions/licensing; evidence reviewer roles and revocation sources/SLA; relation to existing tenant schema; restricted document storage/retention; legal review of personal/business data and cross-border processing. KYCPORT/KYBPORT and blockchain integrations remain optional/research-only pending official API/SDK/sandbox, legal basis and owner approval.

No D1 migration, seed, VERIFIED status or runtime code is included.