# PORTWAY SI — Trade Evidence API and Staging Runbook

**Status:** implementation draft; staging-only until migration, Access and automated tests are accepted.

## Components added

- `migrations/0003_trade_evidence.sql`: workspace-scoped cases, evidence metadata and append-only audit events. Requires the workspace schema from migration 0002.
- `modules/trade-evidence.mjs`: Cloudflare Access verification, active workspace membership lookup, role checks, tenant-scoped D1 queries and atomic case/checklist writes.
- `frontend/app/api/workspaces/route.ts` and `frontend/app/api/trade/[...path]/route.ts`: same-origin server proxy; forwards only the Cloudflare Access assertion and request content, not browser Authorization or cookies.
- `frontend/components/portway/trade-evidence-workflow.tsx`: workspace creation/list, case creation, saved-case list and CSV export.
- `tests/trade-evidence.test.mjs`: input validation, identity denial, tenant boundary, viewer write denial and tenant-scoped query tests.

## Endpoints

All routes require a verified Cloudflare Access JWT and active membership in the requested workspace.

| Method | Path | Minimum role | Purpose |
|---|---|---|---|
| GET | `/api/trade/cases?workspace_id=...` | viewer | List up to 100 cases in this workspace |
| POST | `/api/trade/cases` | sales | Atomically create a case, up to 25 evidence checklist rows and audit events |
| GET | `/api/trade/cases/:case_id` | viewer | Read one case |
| PATCH | `/api/trade/cases/:case_id` | analyst | Update case status and notes |
| GET | `/api/trade/cases/:case_id/evidence?workspace_id=...` | viewer | List evidence metadata |
| POST | `/api/trade/cases/:case_id/evidence` | sales | Add an evidence metadata row and audit event |

Roles follow the existing workspace rank: viewer < sales < analyst < admin < owner. Every data query includes the resolved membership's workspace ID; a client-supplied workspace ID is never accepted as authorization by itself. No delete endpoint is exposed in this first iteration.

### Evidence statuses

- `not_checked`: not reviewed.
- `source_declared`: supplied/declared by the customer; not authenticated.
- `counterparty_confirmed`: confirmation details recorded by the operator.
- `independent_check_recorded`: named checker, method, date and note recorded by an analyst/admin/owner.
- `missing`, `rejected`, `expired`: exception states.

These are workflow assertions and provenance metadata. PORTWAY does not independently certify the truth, legal effect, title, lien priority, creditworthiness or authenticity of a document. A SHA-256 field, when supplied, is metadata only in this version: no file is uploaded, scanned, stored or hashed by the Worker.

## Required staging configuration

1. Confirm the isolated staging D1 database has migration 0002 applied and contains `pw_workspaces` and `pw_workspace_members`. Do not infer this from the repository alone.
2. Review and apply migration 0003 to the dedicated staging database only:

```bash
npx wrangler d1 execute portway-si-staging --remote --file=./migrations/0003_trade_evidence.sql
```

3. The staging OpenNext packaging script pins server-side `PORTWAY_API_ORIGIN` to `https://portway-si-staging.nguyenminh2290.workers.dev`; change that value only if the staging API Worker origin is intentionally changed. The generated frontend Worker receives this as a non-secret `vars` entry.
4. Configure the API Worker with:
   - `ACCESS_ISSUER`: exact Cloudflare Access team issuer URL.
   - `ACCESS_AUD`: the expected audience tag for the Access application protecting the frontend.
   - `ALLOWED_ORIGINS`: must include the exact frontend origin; the staging config includes `https://portway-si-frontend-staging.nguyenminh2290.workers.dev`.
5. Protect the frontend and API origin with the intended Cloudflare Access Email OTP policy. The same Access assertion must be valid for the API Worker audience; verify issuer/audience configuration rather than trusting a browser-provided email or workspace ID.
6. Rebuild/deploy staging frontend and API Worker only after configuration review. No production hostname, D1, KV, secrets or Worker should be changed by this runbook.

## Acceptance gates before any production release

- Migration 0002 and 0003 applied to staging; foreign keys and indexes confirmed.
- Cloudflare Access missing, malformed, expired, wrong issuer and wrong audience rejected.
- Two test organizations/workspaces: cross-tenant list, read, update and evidence access denied.
- Viewer read-only; sales can create; analyst can update case status and record independent-check metadata; admin/owner role tests.
- Case + evidence + audit batch is atomic; duplicate case reference returns conflict.
- Audit events contain actor, workspace, action, object and minimal metadata; no raw documents, credentials or sensitive personal data.
- Next proxy rejects non-HTTPS/malformed API origin, limits request size, forwards Access assertion only and never logs it.
- Frontend TypeScript/build and Worker node tests pass.
- D1 backup/restore and retention/deletion process documented before live customer data.
- Separate security review for file upload, malware scanning, object storage, signed URLs and retention before enabling uploads.

## Current exclusions

No file upload, object storage, malware scanning, digital signature, partner sharing, credit application, lending, payment initiation, custody, token minting or automated legal/financial decision. The API does not ingest these customer records into public RAG or AI prompts.
